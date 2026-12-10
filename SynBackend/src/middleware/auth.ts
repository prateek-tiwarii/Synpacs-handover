import type { Request, Response, NextFunction } from "express";
import { User } from "../models/authModel.js";
import jwt from "jsonwebtoken";

declare global {
  namespace Express {
    interface Request {
      user?: any;
    }
  }
}

const authenticateUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const authHeader = req.headers.authorization;
    
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: "Authorization token required"
      });
    }

    const token = authHeader.substring(7);
    
    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Invalid token format"
      });
    }

    // Decode the JWT token to get the userId
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET as string) as { userId: string };
    } catch (jwtError) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired token"
      });
    }

    const user = await User.findById(decoded.userId).select('-password_hash');
    
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid token"
      });
    }

    if (!user.is_active) {
      return res.status(401).json({
        success: false,
        message: "Account is deactivated"
      });
    }

    req.user = user;
    next();

  } catch (error) {
    console.error("Authentication error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error during authentication"
    });
  }
};

/**
 * Accepts either a service API key (X-API-Key header matching AUTOMATION_API_KEY)
 * or a valid user JWT. Used by endpoints that are consumed both by internal
 * services (e.g. the pusher) and by coordinator users via the UI.
 */
const authenticateServiceOrUser = async (req: Request, res: Response, next: NextFunction) => {
  const apiKeyHeader = req.headers['x-api-key'];
  const configuredKey = process.env.AUTOMATION_API_KEY;

  if (configuredKey && typeof apiKeyHeader === 'string' && apiKeyHeader === configuredKey) {
    req.user = { role: 'service', isService: true };
    return next();
  }

  return authenticateUser(req, res, next);
};

export { authenticateUser, authenticateServiceOrUser };
