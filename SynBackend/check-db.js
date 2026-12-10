import mongoose from 'mongoose';
import { User } from './src/models/authModel.js';
import dotenv from 'dotenv';
dotenv.config();
async function checkBothDBs() {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        // Check 'test' database
        const testUser = await User.findOne({ email: 'super.coordinator@jamunaseva.com' });
        console.log('test DB - user found:', !!testUser);
        // Check 'syncpacs' database
        const syncpacsDb = mongoose.connection.useDb('syncpacs');
        const SyncpacsUser = syncpacsDb.model('User', User.schema);
        const syncpacsUser = await SyncpacsUser.findOne({ email: 'super.coordinator@jamunaseva.com' });
        console.log('syncpacs DB - user found:', !!syncpacsUser);
        if (syncpacsUser) {
            console.log('  full_name:', syncpacsUser.full_name);
            console.log('  role:', syncpacsUser.role);
            console.log('  is_active:', syncpacsUser.is_active);
        }
    }
    catch (error) {
        console.error('Error:', error.message);
    }
    finally {
        await mongoose.connection.close();
        process.exit(0);
    }
}
checkBothDBs();
//# sourceMappingURL=check-db.js.map