const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');

dotenv.config();

const seed = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB for seeding...');

    // Clear existing users
    await User.deleteMany({});
    console.log('Cleared existing users.');

    // Create Admin
    await User.create({
      name: 'Super Admin',
      email: 'admin@example.com',
      password: 'password123',
      role: 'admin',
      phone: '9876543210'
    });
    console.log('Admin user created: admin@example.com / password123');

    // Create Patient
    await User.create({
      name: 'John Patient',
      email: 'patient@example.com',
      password: 'password123',
      role: 'patient',
      phone: '9876543211',
      age: 30,
      gender: 'male',
      address: '123 Rural St'
    });
    console.log('Patient user created: patient@example.com / password123');

    // Create Doctor
    await User.create({
      name: 'Dr. Smith',
      email: 'doctor@example.com',
      password: 'password123',
      role: 'doctor',
      phone: '9876543212',
      specialization: 'General Physician',
      qualification: 'MBBS',
      experience: 10,
      hospital: 'City Clinic',
      consultationFee: 500
    });
    console.log('Doctor user created: doctor@example.com / password123');

    console.log('Seeding completed successfully.');
    process.exit(0);
  } catch (error) {
    console.error('Seeding failed:', error);
    process.exit(1);
  }
};

seed();
