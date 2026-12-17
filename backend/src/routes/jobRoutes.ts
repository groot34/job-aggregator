import { Router } from 'express';
import { createJobsBatch, getJobs, cleanupOldJobs, setJobApplied, setJobSaved } from '../controllers/jobController';

const router = Router();

router.post('/batch', createJobsBatch);
router.get('/', getJobs);
router.patch('/:id/saved', setJobSaved);
router.patch('/:id/applied', setJobApplied);
router.delete('/cleanup', cleanupOldJobs);

export default router;
