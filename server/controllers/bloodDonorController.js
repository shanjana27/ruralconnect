const BloodDonor = require('../models/BloodDonor');
const BloodRequest = require('../models/BloodRequest');

exports.registerDonor = async (req, res) => {
  try {
    const payload = { ...req.body };
    if (!req.user) return res.status(401).json({ success: false, message: 'You must be logged in to register.' });
    
    // Check if donor already exists
    const existingDonor = await BloodDonor.findOne({ userId: req.user.id });
    if (existingDonor) {
      return res.status(400).json({ success: false, message: 'You have already registered as a donor.' });
    }

    payload.userId = req.user.id;
    payload.status = 'pending';
    
    if (payload.age < 18 || payload.weight < 50 || payload.recentIllness) {
       payload.availability = 'unavailable';
       payload.medicalStatus = 'Automatically flagged as ineligible due to basic health criteria (Age < 18, Weight < 50, or Recent Illness).';
    }

    const donor = await BloodDonor.create(payload);
    
    // Auto-update overarching User auth context block
    const User = require('../models/User');
    await User.findByIdAndUpdate(req.user.id, { donorStatus: 'pending' });

    res.status(201).json({ success: true, data: donor });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getMyDonorProfile = async (req, res) => {
  try {
    const donor = await BloodDonor.findOne({ userId: req.user.id });
    if (!donor) return res.status(404).json({ success: false, message: 'Donor profile not found' });
    res.json({ success: true, data: donor });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getDonors = async (req, res) => {
  try {
    const { bloodGroup, location, search } = req.query;
    const query = { isActive: true, availability: 'available', status: 'approved' };
    if (bloodGroup) query.bloodGroup = bloodGroup;
    if (location) query.location = { $regex: location, $options: 'i' };
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { location: { $regex: search, $options: 'i' } }
      ];
    }
    const donors = await BloodDonor.find(query)
      .select('-phone') // Hide phone publicly
      .sort({ isVerified: -1, createdAt: -1 });
    res.json({ success: true, count: donors.length, data: donors });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateDonor = async (req, res) => {
  try {
    const { status } = req.body;
    const donor = await BloodDonor.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!donor) return res.status(404).json({ success: false, message: 'Donor not found' });
    
    if (status) {
       const User = require('../models/User');
       if (status === 'approved') {
          await User.findByIdAndUpdate(donor.userId, { isDonor: true, donorStatus: 'approved' });
       } else if (status === 'rejected') {
          await User.findByIdAndUpdate(donor.userId, { isDonor: false, donorStatus: 'rejected' });
       }
    }
    
    res.json({ success: true, data: donor });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteDonor = async (req, res) => {
  try {
    const donor = await BloodDonor.findByIdAndDelete(req.params.id);
    if (!donor) return res.status(404).json({ success: false, message: 'Donor not found' });
    res.json({ success: true, message: 'Donor deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getBloodStats = async (req, res) => {
  try {
    const groups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
    const stats = await Promise.all(
      groups.map(async (g) => ({
        group: g,
        count: await BloodDonor.countDocuments({ bloodGroup: g, isActive: true, availability: 'available' })
      }))
    );
    const emergencyToday = await BloodRequest.countDocuments({
      emergency: true,
      createdAt: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) }
    });
    const totalDonors = await BloodDonor.countDocuments({ isActive: true });
    res.json({ success: true, data: { stats, emergencyToday, totalDonors } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createRequest = async (req, res) => {
  try {
    const request = await BloodRequest.create({ ...req.body, requestedBy: req.user.id });
    res.status(201).json({ success: true, data: request });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getMyRequests = async (req, res) => {
  try {
    const requests = await BloodRequest.find({ requestedBy: req.user.id })
      .populate('donor', 'name bloodGroup location phone availability')
      .sort('-createdAt');
    res.json({ success: true, data: requests });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getAllRequests = async (req, res) => {
  try {
    const query = {};
    if (req.query.emergency === 'true') query.emergency = true;
    if (req.query.status) query.status = req.query.status;
    const requests = await BloodRequest.find(query)
      .populate('requestedBy', 'name phone')
      .populate('donor', 'name bloodGroup location phone')
      .sort({ emergency: -1, createdAt: -1 });
    res.json({ success: true, data: requests });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateRequestStatus = async (req, res) => {
  try {
    const { status, donorId } = req.body;

    // Eligibility check
    if (status === 'accepted') {
      const isAdmin = req.user && req.user.role === 'admin';
      
      if (!donorId && !isAdmin) {
        return res.status(400).json({ success: false, message: 'Donor ID is required to accept a request.' });
      }

      const existingRequest = await BloodRequest.findById(req.params.id);
      if (existingRequest.status === 'accepted' || existingRequest.status === 'completed') {
        return res.status(400).json({ success: false, message: 'This request has already been accepted or completed.' });
      }

      const donor = await BloodDonor.findById(donorId);
      if (!donor) return res.status(404).json({ success: false, message: 'Donor profile not found' });
      
      if (donor.age < 18 || donor.weight < 50 || donor.recentIllness) {
        return res.status(400).json({ success: false, message: 'Medical Check Failed: Age < 18, Weight < 50kg, or Recent Illness reported. Not eligible.' });
      }
      
      if (donor.availability !== 'available') {
        return res.status(400).json({ success: false, message: 'You are not eligible to donate at this time. Status must be available.' });
      }
      
      if (donor.lastDonationDate) {
        const diffDays = Math.ceil(Math.abs(new Date() - new Date(donor.lastDonationDate)) / (1000 * 60 * 60 * 24));
        if (diffDays < 90) {
          return res.status(400).json({ success: false, message: 'You are not eligible to donate at this time. At least 3 months must pass since last donation.' });
        }
      }
    }

    const update = { status };
    if (status === 'accepted') update.acceptedAt = new Date();
    if (status === 'completed') update.completedAt = new Date();
    if (donorId) update.donor = donorId;
    const request = await BloodRequest.findByIdAndUpdate(req.params.id, update, { new: true })
      .populate('donor', 'name bloodGroup location phone');
    if (!request) return res.status(404).json({ success: false, message: 'Request not found' });

    // Gamification & History Trigger
    if (status === 'completed' && request.donor) {
      const donorDoc = await BloodDonor.findById(request.donor._id);
      if (donorDoc) {
         donorDoc.points += 10;
         donorDoc.donationCount += 1;
         donorDoc.lastDonationDate = new Date();
         
         // Auto-badges
         if (donorDoc.donationCount >= 3 && !donorDoc.badges.includes('Hero Donor')) donorDoc.badges.push('Hero Donor');
         if (donorDoc.donationCount >= 5 && !donorDoc.badges.includes('Life Saver')) donorDoc.badges.push('Life Saver');
         if (request.emergency && !donorDoc.badges.includes('Emergency Responder')) donorDoc.badges.push('Emergency Responder');
         
         await donorDoc.save();
      }
    }

    if (req.io) {
      req.io.emit('blood-request-updated', request);
    }

    res.json({ success: true, data: request });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getAllRequestsAdmin = async (req, res) => {
  try {
    const requests = await BloodRequest.find()
      .populate('requestedBy', 'name email phone')
      .populate('donor', 'name bloodGroup location phone')
      .sort('-createdAt');
    res.json({ success: true, data: requests });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getAllDonorsAdmin = async (req, res) => {
  try {
    const donors = await BloodDonor.find()
      .populate('userId', 'email isDonor donorStatus')
      .sort({ createdAt: -1 });
    res.json({ success: true, count: donors.length, data: donors });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
