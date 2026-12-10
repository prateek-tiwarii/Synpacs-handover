#!/bin/bash

# Script to create a hospital via API
# Usage: ./create_hospital.sh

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
    
    if ! command -v curl &> /dev/null; then
        print_error "curl is not installed. Please install curl first."
        exit 1
    fi
    
    if ! command -v jq &> /dev/null; then
        print_warning "jq is not installed. JSON output will not be formatted."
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

# Function to validate subscription plan
validate_subscription() {
    local subscription=$1
    if [[ "$subscription" == "basic" || "$subscription" == "premium" || "$subscription" == "enterprise" ]]; then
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

# Function to get API base URL
get_api_base_url() {
    local env_file="$1"
    
    if [ -f "$env_file" ]; then
        if grep -q "API_URL" "$env_file"; then
            local api_url=$(grep "^API_URL" "$env_file" | cut -d '=' -f2 | tr -d '"' | tr -d "'" | tr -d ' ')
            if [ -n "$api_url" ]; then
                echo "$api_url"
                return
            fi
        fi
        
        if grep -q "PORT" "$env_file"; then
            local port=$(grep "^PORT" "$env_file" | cut -d '=' -f2 | tr -d '"' | tr -d "'" | tr -d ' ')
            if [ -n "$port" ]; then
                echo "http://localhost:$port"
                return
            fi
        fi
    fi
    
    echo "http://localhost:3000"
}

# Function to create the hospital
create_hospital() {
    local project_root=$1
    print_status "Starting hospital creation process..."
    
    # Get hospital information
    echo
    print_status "Enter hospital details:"
    hospital_name=$(get_user_input "Enter hospital name")
    hospital_address=$(get_user_input "Enter hospital address")
    hospital_phone=$(get_user_input "Enter hospital phone number" validate_phone)
    hospital_email=$(get_user_input "Enter hospital email" validate_email)
    
    # Get subscription plan
    echo
    print_status "Subscription plans: basic, premium, enterprise"
    while true; do
        read -p "Enter subscription plan (default: basic): " subscription
        if [ -z "$subscription" ]; then
            subscription="basic"
            break
        fi
        
        if validate_subscription "$subscription"; then
            break
        else
            print_error "Invalid subscription plan. Please choose: basic, premium, or enterprise"
        fi
    done
    
    # Get API base URL
    api_base_url=$(get_api_base_url "$project_root/.env")
    api_endpoint="${api_base_url}/api/v1/hospital/add-new-hospital"
    
    print_status "Calling API endpoint: $api_endpoint"
    
    # Create hospital via API
    response=$(curl -s -w "\n%{http_code}" -X POST "$api_endpoint" \
        -H "Content-Type: application/json" \
        -d "{
            \"name\": \"$hospital_name\",
            \"address\": \"$hospital_address\",
            \"phone\": \"$hospital_phone\",
            \"email\": \"$hospital_email\",
            \"subscription\": \"$subscription\"
        }" 2>&1)
    
    http_code=$(echo "$response" | tail -n1)
    response_body=$(echo "$response" | sed '$d')
    
    if [ "$http_code" -eq 201 ] || [ "$http_code" -eq 200 ]; then
        print_success "Hospital created successfully!"
        echo
        
        if command -v jq &> /dev/null; then
            echo "$response_body" | jq '.'
        else
            echo "$response_body"
        fi
        
        echo
        print_success "Summary:"
        echo "  Hospital Name: $hospital_name"
        echo "  Address: $hospital_address"
        echo "  Phone: $hospital_phone"
        echo "  Email: $hospital_email"
        echo "  Subscription: $subscription"
        
        if command -v jq &> /dev/null; then
            hospital_id=$(echo "$response_body" | jq -r '.data._id // .data.id // empty')
            if [ -n "$hospital_id" ] && [ "$hospital_id" != "null" ]; then
                echo "  Hospital ID: $hospital_id"
            fi
        fi
        
    else
        print_error "Failed to create hospital. HTTP Status: $http_code"
        echo "$response_body"
        exit 1
    fi
}

# Function to check if .env file exists
check_env_file() {
    local env_file="$1"
    
    if [ ! -f "$env_file" ]; then
        print_warning ".env file not found. Using default API URL: http://localhost:3000"
        print_status "You can create a .env file with PORT or API_URL to customize the API endpoint."
        return
    fi
    
    print_success ".env file found"
}

# Main execution
main() {
    echo "=========================================="
    echo "  Hospital Creation Script"
    echo "=========================================="
    echo
    print_status "This script creates a new hospital via the API endpoint."
    echo
    
    # Find project root directory
    PROJECT_ROOT=$(find_project_root)
    
    # Check dependencies
    check_dependencies
    
    # Check .env file
    check_env_file "$PROJECT_ROOT/.env"
    
    # Create hospital
    create_hospital "$PROJECT_ROOT"
    
    print_success "Script completed successfully!"
}

# Run main function
main "$@"

