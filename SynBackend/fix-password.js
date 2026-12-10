import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from './src/models/authModel.js';
import dotenv from 'dotenv';
dotenv.config();
async function fixSuperCoordinator() {
    const email = 'super.coordinator@jamunaseva.com';
    const newPassword = 'password123';
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('Connected to MongoDB');
        const user = await User.findOne({ email });
        if (!user) {
            console.log(`User ${email} NOT FOUND in database.`);
            console.log('Run the seed script (npm run seed) to create it, or create manually.');
        }
        else {
            console.log(`Found user: ${user.full_name} (role: ${user.role})`);
            console.log('Resetting password to: password123');
            user.password_hash = await bcrypt.hash(newPassword, 10);
            await user.save();
            console.log('Password reset successful. Try logging in again.');
        }
    }
    catch (error) {
        console.error('Error:', error.message);
    }
    finally {
        await mongoose.connection.close();
        console.log('Disconnected.');
        process.exit(0);
    }
}
fixSuperCoordinator();
//# sourceMappingURL=fix-password.js.map