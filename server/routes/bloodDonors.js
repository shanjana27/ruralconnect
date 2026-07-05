const express = require('express');
const { protect, authorize } = require('../middleware/auth');
const {
  registerDonor,
  getMyDonorProfile,
  getDonors,
  updateDonor,
  deleteDonor,
  getBloodStats,
  createRequest,
  getMyRequests,
  getAllRequests,
  updateRequestStatus,
  getAllRequestsAdmin,
  getAllDonorsAdmin
} = require('../controllers/bloodDonorController');

const router = express.Router();

router.get('/me', protect, getMyDonorProfile);
router.get('/donors', protect, getDonors);
router.get('/donors/admin', protect, authorize('admin'), getAllDonorsAdmin);
router.post('/donors', protect, authorize('patient', 'admin'), registerDonor);
router.put('/donors/:id', protect, authorize('admin'), updateDonor);
router.delete('/donors/:id', protect, authorize('admin'), deleteDonor);

router.get('/stats', protect, getBloodStats);

router.post('/requests', protect, authorize('patient', 'admin'), createRequest);
router.get('/requests/mine', protect, authorize('patient'), getMyRequests);
router.get('/requests/all', protect, getAllRequests);
router.put('/requests/:id/status', protect, updateRequestStatus);
router.get('/requests', protect, authorize('admin'), getAllRequestsAdmin);

module.exports = router;
