export interface IHospitalRequest {
    name: string;
    address: string;
    phone: string;
    email?: string;
    subscription: {
        plan: 'basic' | 'premium' | 'enterprise';
    };
}

export interface IHospital {
    _id: mongoose.Types.ObjectId;
    name: string;
    address: string;
    phone: string;
    email: string;
    subscription: {
        plan: 'basic' | 'premium' | 'enterprise';
    };
}
