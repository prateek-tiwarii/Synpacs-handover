import mongoose from "mongoose";

export const connectDB = async () => {
    try {
        if(!process.env.MONGO_URI) {
            console.error('MONGO_URI is not defined');
            process.exit(1)
        }
        await mongoose.connect(process.env.MONGO_URI as string, {
            serverSelectionTimeoutMS: 10000,
            socketTimeoutMS: 45000,
        });
        console.log('Connected to MongoDB');
    } catch (error) {
        console.log('Error connecting to MongoDB:', error);
        process.exit(1);
    }
};