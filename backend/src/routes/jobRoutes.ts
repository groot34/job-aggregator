import { Router } from 'express';
import {
  createJobsBatch,
  getJobs,
  cleanupOldJobs,
  setJobApplied,
  setJobSaved,
  setJobNotApplied,
  deleteJob,
} from '../controllers/jobController';

const router = Router();

router.post('/batch', createJobsBatch);
router.get('/', getJobs);
router.patch('/:id/saved', setJobSaved);
router.patch('/:id/applied', setJobApplied);
router.patch('/:id/not-applied', setJobNotApplied);
router.delete('/cleanup', cleanupOldJobs);
router.delete('/:id', deleteJob);

export default router;
