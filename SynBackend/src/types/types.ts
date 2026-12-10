import type mongoose from "mongoose";

export interface IHospitalRequest {
    name: string;
    pac_name?: string;
    address: string;
    phone: string;
    email?: string;
    subscription?: 'basic' | 'premium' | 'enterprise';
}

export interface IHospital {
    _id: mongoose.Types.ObjectId;
    name: string;
    pac_name: string;
    address: string;
    phone: string;
    email?: string;
    subscription: 'basic' | 'premium' | 'enterprise';
}
