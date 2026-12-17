import { Request, Response } from 'express';
import Job from '../models/Job';

const SENIOR_TITLE_REGEX =
  /\b(senior|sr\.?|staff|principal|lead|manager|head|director|architect|vp|president|supervisor|expert|specialist|consultant|sde\s*(2|ii|3|iii)|software engineer\s*(ii|iii|2|3)|developer\s*(ii|iii|2|3)|engineer\s*(ii|iii|2|3))\b/i;

const HIGHER_EXPERIENCE_REGEX =
  /\b((?:2|3|4|5|6|7|8|9|10)\+?\s*(?:year|years)|minimum\s*(?:2|3|4|5|6|7|8|9|10)\s*(?:year|years)|at least\s*(?:2|3|4|5|6|7|8|9|10)\s*(?:year|years)|(?:2|3|4|5|6|7|8|9|10)\s*(?:year|years)\s+of experience|(?:2|3|4|5|6|7|8|9|10)\s*(?:year|years)\s+experience)\b/i;

// POST /api/jobs/batch
// Receive a batch of jobs from the scraper
export const createJobsBatch = async (req: Request, res: Response) => {
  try {
    const jobs = req.body;
    if (!Array.isArray(jobs)) {
      return res.status(400).json({ message: 'Payload must be an array of jobs' });
    }

    // Deduplicate incoming batch by normalized title + company
    const seenTitleCompany = new Set<string>();
    const dedupedJobs = jobs.filter((job) => {
      const key = `${String(job.title ?? '').trim().toLowerCase()}|${String(job.company ?? '').trim().toLowerCase()}`;
      if (seenTitleCompany.has(key)) return false;
      seenTitleCompany.add(key);
      return true;
    });

    // Never resurrect jobs the user permanently deleted from Not Applied
    const incomingExternalIds = dedupedJobs.map((j) => j.externalId).filter(Boolean);
    const rejectedDocs = incomingExternalIds.length > 0
      ? await Job.find({ externalId: { $in: incomingExternalIds }, rejected: true }).select('externalId').lean()
      : [];
    const rejectedSet = new Set(rejectedDocs.map((d) => d.externalId));
    const uniqueJobs = dedupedJobs.filter((j) => !rejectedSet.has(j.externalId));

    const batchNow = new Date();

    const operations = uniqueJobs.map((job) => {
      // Fields that should be written only on first insert and never overwritten
      // by subsequent re-scrapes (otherwise postedAt / firstScrapedAt keep jumping
      // to "Now" every run and we lose the real age & discovery batch of a listing).
      const setOnInsert: Record<string, unknown> = {
        externalId: job.externalId,
        postedAt: job.postedAt ?? batchNow,
        firstScrapedAt: batchNow,
      };

      // Fields that may legitimately change between scrapes (tags improve,
      // salary/description/location are refreshed, etc.)
      const $set: Record<string, unknown> = {
        title: job.title,
        company: job.company,
        location: job.location ?? '',
        description: job.description ?? '',
        url: job.url,
        source: job.source,
        scrapedAt: batchNow,
        remote: job.remote ?? false,
        active: true,
      };
      if (job.salary !== undefined && job.salary !== null) $set.salary = job.salary;
      if (job.companyLogo) $set.companyLogo = job.companyLogo;
      if (Array.isArray(job.tags)) $set.tags = job.tags;

      return {
        updateOne: {
          filter: { externalId: job.externalId },
          update: { $setOnInsert: setOnInsert, $set },
          upsert: true,
        },
      };
    });

    const now = batchNow;
    const sourcesInBatch = [...new Set(jobs.map((j) => j.source).filter(Boolean) as string[])];
    const externalIdsInBatch = [...new Set(jobs.map((j) => j.externalId).filter(Boolean) as string[])];

    if (operations.length > 0) {
      const result = await Job.bulkWrite(operations);
      console.log(`📦 Processed ${jobs.length} jobs: ${result.upsertedCount} inserted, ${result.modifiedCount} updated.`);

      // ---------------------------------------------------------------------
      // 1. Mark-stale: any job from the scraped sources that was NOT re-seen
      //    in this batch AND has not been scraped in the last ~12h (6 cron
      //    cycles at 2h intervals) is very likely "no longer on the site".
      // ---------------------------------------------------------------------
      const recentlyScrapedCutoff = new Date(now.getTime() - 12 * 60 * 60 * 1000);
      let staled = 0;
      if (sourcesInBatch.length > 0) {
        const staleRes = await Job.updateMany(
          {
            source: { $in: sourcesInBatch },
            active: true,
            scrapedAt: { $lt: recentlyScrapedCutoff },
            ...(externalIdsInBatch.length > 0 ? { externalId: { $nin: externalIdsInBatch } } : {}),
          },
          { $set: { active: false } }
        );
        staled = staleRes.modifiedCount ?? 0;
        if (staled > 0) {
          console.log(`🧽 Marked ${staled} jobs INACTIVE (disappeared from source and not re-scraped since ${recentlyScrapedCutoff.toISOString()})`);
        }
      }

      // ---------------------------------------------------------------------
      // 2. Hard-delete ceiling: anything older than 15 days regardless, plus
      //    any already-inactive job that was last updated more than 14d ago.
      //    Never delete jobs the user has marked as applied or saved.
      // ---------------------------------------------------------------------
      const postedCutoff = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
      const inactiveUpdatedCutoff = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
      const deletedRes = await Job.deleteMany({
        applied: { $ne: true },
        saved: { $ne: true },
        $or: [
          { postedAt: { $lt: postedCutoff } },
          { active: false, updatedAt: { $lt: inactiveUpdatedCutoff } },
        ],
      });
      if (deletedRes.deletedCount) {
        console.log(`🗑️  Hard-deleted ${deletedRes.deletedCount} jobs (posted>15d OR inactive>14d)`);
      }

      // ---------------------------------------------------------------------
      // 3. Deduplicate existing DB rows with identical (title, company),
      //    keeping applied/saved jobs first, then the most recently scraped copy.
      // ---------------------------------------------------------------------
      const dupGroups = await Job.aggregate([
        { $sort: { applied: -1, saved: -1, scrapedAt: -1, postedAt: -1 } },
        {
          $group: {
            _id: {
              title: { $toLower: { $trim: { input: '$title' } } },
              company: { $toLower: { $trim: { input: '$company' } } },
            },
            ids: { $push: '$_id' },
            count: { $sum: 1 },
          },
        },
        { $match: { count: { $gt: 1 } } },
      ]);
      const dupIdsToDelete = dupGroups.flatMap((g) => g.ids.slice(1));
      if (dupIdsToDelete.length > 0) {
        await Job.deleteMany({
          _id: { $in: dupIdsToDelete },
          applied: { $ne: true },
          saved: { $ne: true },
        });
        console.log(`🧹 Deduplicated ${dupIdsToDelete.length} duplicate job listings`);
      }

      return res.status(200).json({
        message: 'Batch processed',
        inserted: result.upsertedCount,
        updated: result.modifiedCount,
        markedInactive: staled,
        hardDeleted: deletedRes.deletedCount ?? 0,
      });
    }

    res.status(200).json({ message: 'No jobs to process' });
  } catch (error) {
    console.error('Error in createJobsBatch:', error);
    res.status(500).json({ message: 'Internal Server Error' });
  }
};

// GET /api/jobs
export const getJobs = async (req: Request, res: Response) => {
  try {
    const { page = 1, limit = 20, tag, search, remote, location, saved, savedIds, applied, appliedIds, notApplied, scrapeStatus } = req.query;

    const showAppliedOnly = applied === 'true';
    const showSavedOnly = saved === 'true';
    const showNotAppliedOnly = notApplied === 'true';
    const fifteenDaysAgo = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000);

    let query: any;
    if (showAppliedOnly) {
      const ids = typeof appliedIds === 'string' ? appliedIds.split(',').filter(Boolean) : [];
      query = ids.length > 0
        ? { rejected: { $ne: true }, $or: [{ applied: true }, { _id: { $in: ids } }] }
        : { rejected: { $ne: true }, applied: true };
    } else if (showSavedOnly) {
      const ids = typeof savedIds === 'string' ? savedIds.split(',').filter(Boolean) : [];
      query = ids.length > 0
        ? { rejected: { $ne: true }, $or: [{ saved: true }, { _id: { $in: ids } }] }
        : { rejected: { $ne: true }, saved: true };
    } else if (showNotAppliedOnly) {
      query = {
        rejected: { $ne: true },
        notApplied: true,
      };
    } else {
      query = {
        active: true,
        rejected: { $ne: true },
        applied: { $ne: true },
        notApplied: { $ne: true },
        postedAt: { $gte: fifteenDaysAgo },
        title: { $not: SENIOR_TITLE_REGEX },
        description: { $not: HIGHER_EXPERIENCE_REGEX },
      };
      if (savedIds) {
        const ids = (savedIds as string).split(',').filter(Boolean);
        if (ids.length > 0) {
          query._id = { $in: ids };
        }
      }
    }

    if (tag) {
      query.tags = tag; // Wait, actually should probably handle multiple tags, maybe later, but let's just stick to single tag or whatever UI sends
    }
    
    if (remote === 'true') {
      query.remote = true;
    }
    
    if (location) {
      query.location = { $regex: location, $options: 'i' };
    }

    if (search) {
      const searchConditions = [
        { title: { $regex: search, $options: 'i' } },
        { company: { $regex: search, $options: 'i' } }
      ];
      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: searchConditions }];
        delete query.$or;
      } else {
        query.$or = searchConditions;
      }
    }

    // Determine the latest scrape batch timestamp so we can segregate
    // newly discovered jobs in the latest run from previously scraped ones.
    let latestScrapeAt: Date | null = null;
    let latestScrapeCutoff: Date | null = null;
    let newCount = 0;

    if (!showAppliedOnly && !showSavedOnly && !showNotAppliedOnly) {
      const latestDoc = await Job.findOne({ active: true })
        .sort({ scrapedAt: -1 })
        .select('scrapedAt')
        .lean();

      if (latestDoc?.scrapedAt) {
        latestScrapeAt = new Date(latestDoc.scrapedAt);
        latestScrapeCutoff = new Date(latestScrapeAt.getTime() - 5 * 60 * 1000);
        newCount = await Job.countDocuments({
          ...query,
          firstScrapedAt: { $gte: latestScrapeCutoff },
        });
      }

      if (scrapeStatus === 'new' && latestScrapeCutoff) {
        query.firstScrapedAt = { $gte: latestScrapeCutoff };
      } else if (scrapeStatus === 'earlier' && latestScrapeCutoff) {
        const earlierCond = {
          $or: [
            { firstScrapedAt: { $lt: latestScrapeCutoff } },
            { firstScrapedAt: { $exists: false } },
          ],
        };
        if (query.$and) {
          query.$and.push(earlierCond);
        } else {
          query.$and = [earlierCond];
        }
      }
    }

    const currentPage = Math.max(1, parseInt(String(page), 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 20));

    let jobs: any[];
    if (!showAppliedOnly && !showSavedOnly && !showNotAppliedOnly && latestScrapeCutoff) {
      jobs = await Job.aggregate([
        { $match: query },
        {
          $addFields: {
            isNewScrape: {
              $gte: [{ $ifNull: ['$firstScrapedAt', new Date(0)] }, latestScrapeCutoff],
            },
          },
        },
        { $sort: { isNewScrape: -1, postedAt: -1 } },
        { $skip: (currentPage - 1) * pageSize },
        { $limit: pageSize },
      ]);
    } else {
      const sortOrder: Record<string, 1 | -1> = showAppliedOnly
        ? { appliedAt: -1, postedAt: -1 }
        : showNotAppliedOnly
        ? { notAppliedAt: -1, postedAt: -1 }
        : { postedAt: -1 };
      jobs = await Job.find(query)
        .sort(sortOrder)
        .skip((currentPage - 1) * pageSize)
        .limit(pageSize);
    }

    const total = await Job.countDocuments(query);

    // Compute accurate per-bucket counts from MongoDB so UI tabs always show true numbers
    const allBucketQuery = {
      active: true,
      rejected: { $ne: true },
      applied: { $ne: true },
      notApplied: { $ne: true },
      postedAt: { $gte: fifteenDaysAgo },
      title: { $not: SENIOR_TITLE_REGEX },
      description: { $not: HIGHER_EXPERIENCE_REGEX },
    };
    const [allCount, savedCount, appliedCount, wontApplyCount] = await Promise.all([
      Job.countDocuments(allBucketQuery),
      Job.countDocuments({ rejected: { $ne: true }, saved: true }),
      Job.countDocuments({ rejected: { $ne: true }, applied: true }),
      Job.countDocuments({ rejected: { $ne: true }, notApplied: true }),
    ]);

    res.json({
      jobs,
      total,
      currentPage,
      totalPages: Math.ceil(total / pageSize),
      latestScrapeAt,
      newCount,
      counts: {
        all: allCount,
        saved: savedCount,
        applied: appliedCount,
        wontApply: wontApplyCount,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching jobs' });
  }
};

// PATCH /api/jobs/:id/saved
// Mark or unmark a job as saved so it is preserved from age/stale cleanup
export const setJobSaved = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const saved = req.body?.saved !== false;

    const job = await Job.findByIdAndUpdate(
      id,
      { $set: { saved } },
      { new: true }
    );

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    res.status(200).json({ job });
  } catch (error) {
    console.error('Error in setJobSaved:', error);
    res.status(500).json({ message: 'Error updating saved status' });
  }
};

// PATCH /api/jobs/:id/applied
// Mark or unmark a job as applied so it is preserved from age/stale cleanup
export const setJobApplied = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const applied = req.body?.applied !== false;

    const job = await Job.findByIdAndUpdate(
      id,
      {
        $set: {
          applied,
          appliedAt: applied ? new Date() : null,
        },
      },
      { new: true }
    );

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    res.status(200).json({ job });
  } catch (error) {
    console.error('Error in setJobApplied:', error);
    res.status(500).json({ message: 'Error updating applied status' });
  }
};

// PATCH /api/jobs/:id/not-applied
// Move a job to or from the "Not Applied" folder
export const setJobNotApplied = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const notApplied = req.body?.notApplied !== false;

    const job = await Job.findByIdAndUpdate(
      id,
      {
        $set: {
          notApplied,
          notAppliedAt: notApplied ? new Date() : null,
          ...(notApplied ? { saved: false, applied: false, appliedAt: null } : {}),
        },
      },
      { new: true }
    );

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    res.status(200).json({ job });
  } catch (error) {
    console.error('Error in setJobNotApplied:', error);
    res.status(500).json({ message: 'Error updating not-applied status' });
  }
};

// DELETE /api/jobs/:id
// Permanently reject/hide a job (only triggered from Not Applied folder)
export const deleteJob = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const job = await Job.findByIdAndUpdate(
      id,
      {
        $set: {
          rejected: true,
          active: false,
          notApplied: false,
          saved: false,
          applied: false,
        },
      },
      { new: true }
    );

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    res.status(200).json({ message: 'Job deleted permanently' });
  } catch (error) {
    console.error('Error in deleteJob:', error);
    res.status(500).json({ message: 'Error deleting job' });
  }
};

// DELETE /api/jobs/cleanup
// Remove jobs older than 15 days (excluding applied and saved jobs)
export const cleanupOldJobs = async (req: Request, res: Response) => {
  try {
    const fifteenDaysAgo = new Date();
    fifteenDaysAgo.setDate(fifteenDaysAgo.getDate() - 15);

    const result = await Job.deleteMany({
      applied: { $ne: true },
      saved: { $ne: true },
      postedAt: { $lt: fifteenDaysAgo },
    });

    console.log(`🧹 Cleanup: Removed ${result.deletedCount} jobs older than 15 days`);
    res.status(200).json({
      message: 'Cleanup complete',
      deleted: result.deletedCount,
      cutoffDate: fifteenDaysAgo.toISOString()
    });
  } catch (error) {
    console.error('Error in cleanupOldJobs:', error);
    res.status(500).json({ message: 'Error during cleanup' });
  }
};
