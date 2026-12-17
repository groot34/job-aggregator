import mongoose, { Schema, Document } from 'mongoose';

export interface IJob extends Document {
  externalId: string;
  title: string;
  company: string;
  dedupeKey?: string;
  urlHash?: string;
  companyLogo?: string;
  location: string;
  description: string;
  url: string;
  source: string;
  postedAt: Date;
  scrapedAt: Date;
  firstScrapedAt?: Date;
  remote: boolean;
  salary?: string;
  tags: string[];
  active: boolean;
  saved: boolean;
  applied: boolean;
  appliedAt?: Date;
  notApplied: boolean;
  notAppliedAt?: Date;
  rejected: boolean;
}

const JobSchema: Schema = new Schema({
  externalId: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true },
  company: { type: String, required: true },
  dedupeKey: { type: String, index: true },
  urlHash: { type: String, index: true },
  companyLogo: { type: String },
  location: { type: String, required: true },
  description: { type: String },
  url: { type: String, required: true },
  source: { type: String, required: true },
  postedAt: { type: Date, required: true },
  scrapedAt: { type: Date, default: Date.now },
  firstScrapedAt: { type: Date, default: Date.now, index: true },
  remote: { type: Boolean, default: false },
  salary: { type: String },
  tags: { type: [String], index: true },
  active: { type: Boolean, default: true },
  saved: { type: Boolean, default: false, index: true },
  applied: { type: Boolean, default: false, index: true },
  appliedAt: { type: Date },
  notApplied: { type: Boolean, default: false, index: true },
  notAppliedAt: { type: Date },
  rejected: { type: Boolean, default: false, index: true },
}, { timestamps: true });

// Composite index for deduplication safety
JobSchema.index({ title: 1, company: 1 }, { unique: false }); 

export default mongoose.model<IJob>('Job', JobSchema);
