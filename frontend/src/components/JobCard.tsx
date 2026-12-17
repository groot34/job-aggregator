import React, { useState } from 'react';
import { Job } from '../types/job';
import { MapPin, Calendar, ExternalLink, Building2, Bookmark, BookmarkCheck, CheckCircle2, Sparkles, Ban, RotateCcw, Trash2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

interface JobCardProps {
  job: Job;
  onClick: (job: Job) => void;
  isSaved: boolean;
  onToggleSave: (id: string, e: React.MouseEvent) => void;
  isApplied?: boolean;
  appliedAt?: string;
  onApplyClick?: (job: Job) => void;
  onUnmarkApplied?: (id: string, e: React.MouseEvent) => void;
  isNotApplied?: boolean;
  onMoveToNotApplied?: (id: string, e: React.MouseEvent) => void;
  onRestoreFromNotApplied?: (id: string, e: React.MouseEvent) => void;
  onDeleteClick?: (job: Job, e: React.MouseEvent) => void;
}

const JobCard: React.FC<JobCardProps> = ({
  job,
  onClick,
  isSaved,
  onToggleSave,
  isApplied = false,
  appliedAt,
  onApplyClick,
  onUnmarkApplied,
  isNotApplied = false,
  onMoveToNotApplied,
  onRestoreFromNotApplied,
  onDeleteClick,
}) => {
  const [logoError, setLogoError] = useState(false);

  return (
    <div 
      className={`bg-white rounded-xl p-6 hover:shadow-lg transition-shadow duration-300 flex flex-col justify-between h-full group relative overflow-hidden cursor-pointer ${
        job.isNewScrape
          ? 'border border-indigo-300 ring-1 ring-indigo-100'
          : 'border border-gray-200'
      }`}
      onClick={() => onClick(job)}
    >
      {/* Decorative gradient blob */}
      <div
        className={`absolute top-0 right-0 w-24 h-24 rounded-bl-full -mr-4 -mt-4 transition-transform group-hover:scale-110 ${
          job.isNewScrape ? 'bg-indigo-50' : 'bg-blue-50'
        }`}
      />

      {/* Top-right actions */}
      <div className="absolute top-4 right-4 z-10 flex items-center gap-1">
        {!isApplied && !isNotApplied && onMoveToNotApplied && (
          <button
            onClick={(e) => onMoveToNotApplied(job._id, e)}
            className="p-2 rounded-full hover:bg-amber-50 text-gray-400 hover:text-amber-600 transition-colors bg-white/50 backdrop-blur-sm"
            title="Move to Won't Apply"
          >
            <Ban className="w-4 h-4" />
          </button>
        )}
        <button
          onClick={(e) => onToggleSave(job._id, e)}
          className="p-2 rounded-full hover:bg-gray-100 transition-colors bg-white/50 backdrop-blur-sm"
          title={isSaved ? "Remove from saved" : "Save job"}
        >
          {isSaved ? <BookmarkCheck className="w-5 h-5 text-blue-600" /> : <Bookmark className="w-5 h-5 text-gray-400 hover:text-blue-600" />}
        </button>
      </div>

      <div>
        <div className="flex justify-between items-start mb-4 pr-10">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <span className="inline-block px-2 py-1 text-xs font-medium text-blue-600 bg-blue-50 rounded-full">
                {job.source}
              </span>
              {job.isNewScrape && !isApplied && (
                <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-full">
                  <Sparkles className="w-3 h-3" />
                  New Scrape
                </span>
              )}
              {isApplied && (
                <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Applied
                  {(appliedAt || job.appliedAt) && !isNaN(new Date(appliedAt || job.appliedAt || '').getTime())
                    ? ` ${formatDistanceToNow(new Date(appliedAt || job.appliedAt || ''), { addSuffix: true })}`
                    : ''}
                </span>
              )}
            </div>
            <div className="flex items-start gap-3">
              {job.companyLogo && !logoError ? (
                <img
                  src={job.companyLogo}
                  alt={`${job.company} logo`}
                  onError={() => setLogoError(true)}
                  className="w-11 h-11 rounded-lg object-contain bg-white border border-gray-200 p-1 flex-shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-lg bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-500 font-bold text-base flex-shrink-0">
                  {job.company?.charAt(0)?.toUpperCase() || <Building2 className="w-5 h-5" />}
                </div>
              )}
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-gray-900 leading-tight group-hover:text-blue-600 transition-colors">
                  {job.title}
                </h3>
                <div className="flex items-center text-gray-600 mt-1">
                  <Building2 className="w-4 h-4 mr-1.5 flex-shrink-0" />
                  <span className="font-medium text-sm truncate">{job.company}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center text-sm text-gray-500 mb-4 space-x-4">
          <div className="flex items-center">
            <MapPin className="w-4 h-4 mr-1" />
            <span>{job.remote ? 'Remote' : job.location}</span>
          </div>
          <div className="flex items-center">
            <Calendar className="w-4 h-4 mr-1" />
            <span>
              {job.postedAt && !isNaN(new Date(job.postedAt).getTime()) 
                ? formatDistanceToNow(new Date(job.postedAt), { addSuffix: true })
                : 'Recently'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-6">
          {job.tags.slice(0, 3).map((tag, i) => (
            <span 
              key={i} 
              className="px-2.5 py-0.5 text-xs font-medium text-gray-600 bg-gray-100 rounded-md border border-gray-200"
            >
              {tag}
            </span>
          ))}
          {job.tags.length > 3 && (
             <span className="px-2.5 py-0.5 text-xs font-medium text-gray-400 bg-gray-50 rounded-md">
               +{job.tags.length - 3} more
             </span>
          )}
        </div>
      </div>

      {isNotApplied ? (
        <div className="flex items-center gap-2">
          {onRestoreFromNotApplied && (
            <button
              onClick={(e) => onRestoreFromNotApplied(job._id, e)}
              className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-800 text-center font-semibold py-2.5 rounded-lg transition-colors flex items-center justify-center gap-1.5 text-sm"
              title="Move back to All Jobs"
            >
              <RotateCcw className="w-4 h-4" />
              Restore
            </button>
          )}
          {onDeleteClick && (
            <button
              onClick={(e) => onDeleteClick(job, e)}
              className="px-4 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors flex items-center justify-center gap-1.5"
              title="Delete permanently"
            >
              <Trash2 className="w-4 h-4" />
              Delete
            </button>
          )}
        </div>
      ) : isApplied ? (
        <div className="flex items-center gap-2">
          <a
            href={job.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-center font-semibold py-2.5 rounded-lg transition-colors flex items-center justify-center"
          >
            View Posting
            <ExternalLink className="w-4 h-4 ml-2" />
          </a>
          {onUnmarkApplied && (
            <button
              onClick={(e) => onUnmarkApplied(job._id, e)}
              className="px-3 py-2.5 text-xs font-medium text-gray-600 hover:text-red-600 bg-gray-100 hover:bg-red-50 rounded-lg transition-colors"
              title="Move back out of Applied"
            >
              Unmark
            </button>
          )}
        </div>
      ) : (
        <a
          href={job.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.stopPropagation();
            onApplyClick?.(job);
          }}
          className="block w-full bg-gray-900 hover:bg-blue-600 text-white text-center font-semibold py-2.5 rounded-lg transition-colors flex items-center justify-center group-hover:shadow-md"
        >
          Apply Now
          <ExternalLink className="w-4 h-4 ml-2" />
        </a>
      )}
    </div>
  );
};

export default JobCard;
