import mongoose from 'mongoose';

const MONGO_URI = process.env.DATABASE_URL || 'mongodb://localhost:27017/banpick';

export const connectMongoDB = async (): Promise<void> => {
  try {
    await mongoose.connect(MONGO_URI, {
      maxPoolSize: 10,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 5000,
    });
    console.log('MongoDB connected successfully');
  } catch (error) {
    console.error('MongoDB connection error:', error);
    process.exit(1);
  }
};

export const closeMongoDB = async (): Promise<void> => {
  await mongoose.connection.close();
  console.log('MongoDB connection closed');
};

export { mongoose };