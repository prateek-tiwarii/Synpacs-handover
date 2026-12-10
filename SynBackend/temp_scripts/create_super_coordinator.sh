#!/bin/bash

# Script to create a super coordinator for an existing hospital
# Usage: ./create_super_coordinator.sh
# 
# Note: You need the hospital's MongoDB ObjectId to use this script.
# You can find hospital IDs by querying your database or using your API endpoints.

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Function to check if required tools are installed
check_dependencies() {
    print_status "Checking dependencies..."
    
    if ! command -v node &> /dev/null; then
        print_error "Node.js is not installed. Please install Node.js first."
        exit 1
    fi
    
    if ! command -v npm &> /dev/null; then
        print_error "npm is not installed. Please install npm first."
        exit 1
    fi
    
    print_success "All dependencies are available"
}

# Function to validate email format
validate_email() {
    local email=$1
    if [[ $email =~ ^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$ ]]; then
        return 0
    else
        return 1
    fi
}

# Function to validate phone number
validate_phone() {
    local phone=$1
    if [[ $phone =~ ^[0-9]{10,15}$ ]]; then
        return 0
    else
        return 1
    fi
}

# Function to get user input with validation
get_user_input() {
    local prompt=$1
    local validation_func=$2
    local input
    
    while true; do
        read -p "$prompt: " input
        if [ -z "$input" ]; then
            print_error "This field cannot be empty. Please try again."
            continue
        fi
        
        if [ -n "$validation_func" ]; then
            if $validation_func "$input"; then
                break
            else
                print_error "Invalid format. Please try again."
                continue
            fi
        else
            break
        fi
    done
    
    echo "$input"
}

# Function to validate MongoDB ObjectId format
validate_object_id() {
    local id=$1
    if [[ $id =~ ^[0-9a-fA-F]{24}$ ]]; then
        return 0
    else
        return 1
    fi
}

# Function to find project root directory
find_project_root() {
    local script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    local current_dir="$script_dir"
    
    while [ "$current_dir" != "/" ]; do
        if [ -f "$current_dir/package.json" ]; then
            echo "$current_dir"
            return
        fi
        current_dir="$(dirname "$current_dir")"
    done
    
    print_error "Could not find project root directory (package.json not found)"
    exit 1
}

# Function to create the super coordinator
create_super_coordinator() {
    local project_root=$1
    print_status "Starting super coordinator creation process..."
    
    # Get hospital ID
    echo
    print_status "Enter the hospital ID (MongoDB ObjectId):"
    hospital_id=$(get_user_input "Enter hospital ID" validate_object_id)
    
    # Get super coordinator information
    echo
    print_status "Now, let's get the super coordinator information:"
    coordinator_name=$(get_user_input "Enter super coordinator full name")
    coordinator_email=$(get_user_input "Enter super coordinator email" validate_email)
    coordinator_phone=$(get_user_input "Enter super coordinator phone number" validate_phone)
    
    # Get password
    echo
    while true; do
        read -s -p "Enter password for super coordinator: " password
        echo
        if [ ${#password} -lt 8 ]; then
            print_error "Password must be at least 8 characters long. Please try again."
            continue
        fi
        
        read -s -p "Confirm password: " password_confirm
        echo
        if [ "$password" != "$password_confirm" ]; then
            print_error "Passwords do not match. Please try again."
            continue
        fi
        break
    done
    
    # Create the Node.js script to handle database operations
    cat > "$project_root/temp_create_super_coordinator.js" << 'EOF'
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

const HospitalSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    subscription: { 
        type: String, 
        enum: {
            values: ['basic', 'premium', 'enterprise'],
            message: '{VALUE} is not a valid subscription plan',
            default: 'basic',
        }
    }
}, { timestamps: true });

const UserSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password_hash: { type: String, required: true },
    full_name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    role: { type: String, required: true, enum: ['super_coordinator', 'coordinator', 'doctor', 'frontdesk', 'billing', 'accounts'] },
    is_active: { type: Boolean, default: true },
    hospital_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    last_login: { type: Date, default: null }
}, { timestamps: true });

const Hospital = mongoose.model('Hospital', HospitalSchema);
const User = mongoose.model('User', UserSchema);

async function createSuperCoordinator() {
    try {
        // Connect to MongoDB
        if (!process.env.MONGO_URI) {
            throw new Error('MONGO_URI is not defined in environment variables');
        }
        
        await mongoose.connect(process.env.MONGO_URI);
        console.log('Connected to MongoDB');
        
        // Get command line arguments
        const args = process.argv.slice(2);
        const [
            hospitalId,
            coordinatorName,
            coordinatorEmail,
            coordinatorPhone,
            password
        ] = args;
        
        // Validate hospital ID format
        if (!mongoose.Types.ObjectId.isValid(hospitalId)) {
            throw new Error('Invalid hospital ID format');
        }
        
        // Check if hospital exists
        const hospital = await Hospital.findById(hospitalId);
        if (!hospital) {
            throw new Error(`Hospital with ID ${hospitalId} not found`);
        }
        
        console.log('Found hospital:', hospital.name);
        
        // Check if super coordinator already exists for this hospital
        const existingCoordinator = await User.findOne({
            hospital_id: hospital._id,
            role: 'super_coordinator'
        });
        
        if (existingCoordinator) {
            throw new Error(`Super coordinator already exists for hospital: ${hospital.name}`);
        }
        
        // Check if email is already in use
        const existingUser = await User.findOne({ email: coordinatorEmail });
        if (existingUser) {
            throw new Error(`User with email ${coordinatorEmail} already exists`);
        }
        
        // Hash password
        const saltRounds = 12;
        const passwordHash = await bcrypt.hash(password, saltRounds);
        
        // Create super coordinator
        const superCoordinator = await User.create({
            email: coordinatorEmail,
            password_hash: passwordHash,
            full_name: coordinatorName,
            phone: coordinatorPhone,
            role: 'super_coordinator',
            is_active: true,
            hospital_id: hospital._id,
            created_by: null // Super coordinator is created by system
        });
        
        console.log('Super coordinator created successfully:');
        console.log('Name:', superCoordinator.full_name);
        console.log('Email:', superCoordinator.email);
        console.log('Role:', superCoordinator.role);
        console.log('Hospital:', hospital.name);
        console.log('Hospital ID:', hospital._id);
        
        return { success: true, hospital, superCoordinator };
        
    } catch (error) {
        console.error('Error creating super coordinator:', error.message);
        return { success: false, error: error.message };
    } finally {
        await mongoose.disconnect();
        console.log('Disconnected from MongoDB');
    }
}

// Run the function
createSuperCoordinator().then(result => {
    if (result.success) {
        process.exit(0);
    } else {
        process.exit(1);
    }
});
EOF

    # Run the Node.js script
    print_status "Creating super coordinator in database..."
    
    if (cd "$project_root" && node temp_create_super_coordinator.js \
        "$hospital_id" \
        "$coordinator_name" \
        "$coordinator_email" \
        "$coordinator_phone" \
        "$password"); then
        
        print_success "Super coordinator created successfully!"
        echo
        print_success "Summary:"
        echo "  Hospital ID: $hospital_id"
        echo "  Super Coordinator: $coordinator_name"
        echo "  Email: $coordinator_email"
        echo "  Phone: $coordinator_phone"
        echo
        print_warning "Please save the login credentials securely!"
        
    else
        print_error "Failed to create super coordinator. Please check the error messages above."
        exit 1
    fi
    
    # Clean up temporary file
    rm -f "$project_root/temp_create_super_coordinator.js"
}

# Function to check if .env file exists
check_env_file() {
    local env_file="$1"
    
    if [ ! -f "$env_file" ]; then
        print_error ".env file not found. Please create a .env file with MONGO_URI."
        print_status "Example .env file content:"
        echo "MONGO_URI=mongodb://localhost:27017/syncpac"
        exit 1
    fi
    
    if ! grep -q "MONGO_URI" "$env_file"; then
        print_error "MONGO_URI not found in .env file. Please add MONGO_URI to your .env file."
        exit 1
    fi
    
    print_success ".env file found and contains MONGO_URI"
}

# Main execution
main() {
    echo "=========================================="
    echo "  Super Coordinator Creation Script"
    echo "=========================================="
    echo
    print_status "This script creates a super coordinator for an existing hospital."
    print_status "You'll need the hospital's MongoDB ObjectId (24-character hex string)."
    echo
    
    # Find project root directory
    PROJECT_ROOT=$(find_project_root)
    
    # Check dependencies
    check_dependencies
    
    # Check .env file
    check_env_file "$PROJECT_ROOT/.env"
    
    # Install dependencies if node_modules doesn't exist
    if [ ! -d "$PROJECT_ROOT/node_modules" ]; then
        print_status "Installing dependencies..."
        (cd "$PROJECT_ROOT" && npm install)
        print_success "Dependencies installed"
    fi
    
    # Create super coordinator
    create_super_coordinator "$PROJECT_ROOT"
    
    print_success "Script completed successfully!"
}

# Run main function
main "$@"
