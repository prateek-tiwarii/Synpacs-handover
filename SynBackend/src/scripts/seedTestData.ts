import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { Hospital } from '../models/hospitalModel.js';
import { User } from '../models/authModel.js';
import Doctor from '../models/doctorModel.js';
import bcrypt from 'bcryptjs';
import readline from 'readline';

dotenv.config();

// Create readline interface for user input
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// Promisify readline question
const question = (query: string): Promise<string> => {
    return new Promise((resolve) => {
        rl.question(query, resolve);
    });
};

// Random data generators
const specialties = [
    'Cardiology', 'Neurology', 'Orthopedics', 'Pediatrics',
    'Radiology', 'Oncology', 'Dermatology', 'Psychiatry',
    'General Surgery', 'Internal Medicine'
];

const qualifications = [
    'MBBS, MD (Radiology)',
    'MBBS, DNB (Radiology)',
    'MBBS, MD (General Medicine)',
    'MBBS, MS (Surgery)',
    'MBBS, MD (Pediatrics)',
    'MBBS, DM (Cardiology)',
    'MBBS, MD, DM (Neurology)',
    'MBBS, MS (Orthopedics)',
    'MBBS, MD (Dermatology)',
    'MBBS, DPM (Psychiatry)'
];

const scopes = [
    'Radiology',
    'General Practice',
    'Surgical',
    'Pediatric Care',
    'Cardiac Care',
    'Neurological Care',
    'Orthopedic Care',
    'Oncology',
    'Emergency Medicine',
    'Critical Care'
];

const patientTypes = [
    'X-Ray', 'CT Scan', 'MRI', 'Ultrasound',
    'Mammography', 'PET Scan', 'Fluoroscopy'
];

const centers = [
    'Main Building', 'East Wing', 'West Wing',
    'North Campus', 'South Campus', 'Emergency Center'
];

const cases = [
    'Chest X-Ray', 'Brain MRI', 'Abdominal CT',
    'Cardiac Echo', 'Bone Scan', 'Mammogram',
    'Spine MRI', 'Pelvic Ultrasound'
];

const firstNames = [
    'Rahul', 'Priya', 'Amit', 'Sneha', 'Vikram', 'Anjali',
    'Rajesh', 'Kavita', 'Suresh', 'Meera', 'Arjun', 'Pooja',
    'Karan', 'Divya', 'Nikhil', 'Riya', 'Sanjay', 'Neha'
];

const lastNames = [
    'Sharma', 'Patel', 'Kumar', 'Singh', 'Verma', 'Gupta',
    'Reddy', 'Iyer', 'Nair', 'Malhotra', 'Chopra', 'Kapoor'
];

const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const timeSlots = ['09:00-12:00', '12:00-15:00', '15:00-18:00', '18:00-21:00'];

// Helper functions
const randomElement = <T>(array: T[]): T => {
    const element = array[Math.floor(Math.random() * array.length)];
    if (!element) throw new Error('Array is empty');
    return element;
};

const randomElements = <T>(array: T[], count: number): T[] => {
    const shuffled = [...array].sort(() => 0.5 - Math.random());
    return shuffled.slice(0, count);
};

const generatePhone = (): string => {
    return '9' + Math.floor(Math.random() * 1000000000).toString().padStart(9, '0');
};

const generateEmail = (name: string, domain: string = 'example.com'): string => {
    const cleanName = name.toLowerCase().replace(/^dr\.\s*/, '').replace(/\s+/g, '.');
    return `${cleanName}@${domain}`;
};

const generatePatientId = (): string => {
    return 'PAT' + Date.now() + Math.floor(Math.random() * 1000);
};

const generateAccessionNumber = (): string => {
    return 'ACC' + Date.now() + Math.floor(Math.random() * 10000);
};

const generateMedicalRegNumber = (): string => {
    return 'MRN' + Math.floor(Math.random() * 900000 + 100000);
};


// Connect to database
const connectDB = async () => {
    try {
        if (!process.env.MONGO_URI) {
            console.error('❌ MONGO_URI is not defined in .env file');
            process.exit(1);
        }
        await mongoose.connect(process.env.MONGO_URI as string);
        console.log('✅ Connected to MongoDB');
    } catch (error) {
        console.log('❌ Error connecting to MongoDB:', error);
        process.exit(1);
    }
};

// Main seeding function
const seedData = async () => {
    try {
        console.log('\n🏥 Hospital Test Data Seeder\n');
        console.log('='.repeat(50));

        // Get hospital details from user
        console.log('\n📋 Enter Hospital Details:\n');

        const hospitalName = await question('Hospital Name: ');
        const pacName = await question('PACS Name: ');
        const hospitalAddress = await question('Hospital Address: ');
        const hospitalPhone = await question('Hospital Phone (10-15 digits): ');
        const hospitalEmail = await question('Hospital Email (optional, press Enter to skip): ');
        const subscriptionPlan = await question('Subscription Plan (basic/premium/enterprise) [default: basic]: ') || 'basic';

        console.log('\n📊 Test Data Configuration:\n');

        const numDoctors = parseInt(await question('Number of doctors to generate [default: 5]: ') || '5');

        console.log('\n🔄 Starting data generation...\n');

        // Create Hospital
        console.log('Creating hospital...');
        const hospital = await Hospital.create({
            name: hospitalName,
            pac_name: pacName,
            address: hospitalAddress,
            phone: hospitalPhone,
            email: hospitalEmail || undefined,
            subscription: subscriptionPlan as 'basic' | 'premium' | 'enterprise'
        });
        console.log(`✅ Hospital created: ${hospital.name} (ID: ${hospital._id})`);

        // Create Super Coordinator (required for creating doctors)
        console.log('\nCreating super coordinator...');
        const hashedPassword = await bcrypt.hash('password123', 10);
        const superCoordinator = await User.create({
            email: generateEmail('super.coordinator', hospitalName.toLowerCase().replace(/\s+/g, '') + '.com'),
            password_hash: hashedPassword,
            full_name: 'Super Coordinator',
            phone: generatePhone(),
            role: 'super_coordinator',
            hospital_id: [hospital._id],
            is_active: true
        });
        console.log(`✅ Super Coordinator created: ${superCoordinator.email}`);

        // Create Doctors
        console.log(`\nCreating ${numDoctors} doctors...`);
        const doctors = [];
        const doctorUsers = [];

        for (let i = 0; i < numDoctors; i++) {
            const firstName = randomElement(firstNames);
            const lastName = randomElement(lastNames);
            const fullName = `Dr. ${firstName} ${lastName}`;

            // Create User for doctor
            const doctorUser = await User.create({
                email: generateEmail(fullName, hospitalName.toLowerCase().replace(/\s+/g, '') + '.com'),
                password_hash: hashedPassword,
                full_name: fullName,
                phone: generatePhone(),
                role: 'doctor',
                hospital_id: [hospital._id],
                created_by: superCoordinator._id,
                is_active: true
            });
            doctorUsers.push(doctorUser);

            // Create Doctor profile
            const doctor = await Doctor.create({
                doctor_id: doctorUser._id,
                speciality: randomElement(specialties),
                qualification: randomElement(qualifications),
                medical_registration_number: generateMedicalRegNumber(),
                scope: randomElement(scopes),
                availability: [{
                    available_days: randomElements(days, Math.floor(Math.random() * 3) + 3),
                    available_times: randomElements(timeSlots, Math.floor(Math.random() * 2) + 1),
                    on_call: Math.random() > 0.7
                }],
                assignedPatients: []
            });
            doctors.push(doctor);

            console.log(`  ✓ Doctor ${i + 1}: ${fullName} - ${doctor.speciality}`);
        }

        // Summary
        console.log('\n' + '='.repeat(50));
        console.log('✅ Data Seeding Complete!\n');
        console.log('📊 Summary:');
        console.log(`   Hospital: ${hospital.name}`);
        console.log(`   Hospital ID: ${hospital._id}`);
        console.log(`   Super Coordinator: ${superCoordinator.email}`);
        console.log(`   Password (all users): password123`);
        console.log(`   Doctors Created: ${doctors.length}`);
        console.log('\n📋 Doctor Details:');

        for (let i = 0; i < doctors.length; i++) {
            const doctorUser = doctorUsers[i];
            const doctor = doctors[i];
            if (!doctorUser || !doctor) continue;
            console.log(`   ${i + 1}. ${doctorUser.full_name}`);
            console.log(`      Email: ${doctorUser.email}`);
            console.log(`      Specialty: ${doctor.speciality}`);
        }

        console.log('\n' + '='.repeat(50));

    } catch (error: any) {
        console.error('\n❌ Error seeding data:', error.message);
        if (error.errors) {
            Object.keys(error.errors).forEach(key => {
                console.error(`   - ${key}: ${error.errors[key].message}`);
            });
        }
    } finally {
        rl.close();
        await mongoose.connection.close();
        console.log('\n🔌 Database connection closed');
        process.exit(0);
    }
};

// Run the seeder
connectDB().then(() => {
    seedData();
});
