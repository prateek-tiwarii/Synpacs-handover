// middleware/checkPermission.ts

import type { NextFunction, Request, Response } from "express";
import { User } from "../models/authModel.js";

const ROLE_PERMISSIONS = {
  super_coordinator: [
    'user:create:all',
    'user:read:all',
    'user:update:all',
    'user:delete:all',
    'stats:read:hospital',
    'stats:read:recentpatients'
  ],
  coordinator: [
    'user:create:doctor',
    'user:create:frontdesk',
    'user:create:billing',
    'user:create:accounts',
    'user:read:created',
    'patient:assign:doctor',
    'stats:read:department',
    'stats:read:recentpatients'
  ],
  doctor: [
    'patient:read:assigned',
    'appointment:read:own',
    'prescription:create:own'
  ],
};

const ROLE_HIERARCHY = {
  super_coordinator: 3,
  coordinator: 2,
  doctor: 1,
  frontdesk: 1,
  billing: 1,
  accounts: 1
};

const checkUserCreationPermission = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { role: targetRole } = req.body;
    const creatorId = req.user?._id;

    if (!creatorId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const creator = await User.findById(creatorId);
    if (!creator) {
      return res.status(401).json({
        success: false,
        message: "Creator not found"
      });
    }

    if (!targetRole) {
      return res.status(400).json({
        success: false,
        message: "Target role is required"
      });
    }

    const creatorRole = creator.role;
    const creatorLevel = ROLE_HIERARCHY[creatorRole as keyof typeof ROLE_HIERARCHY];
    const targetLevel = ROLE_HIERARCHY[targetRole as keyof typeof ROLE_HIERARCHY];

    if (creatorRole === 'super_coordinator') {
      if (targetRole === 'super_coordinator') {
        return res.status(403).json({
          success: false,
          message: "Cannot create another super_coordinator"
        });
      }
    } else if (creatorRole === 'coordinator') {
      if (targetRole === 'super_coordinator' || targetRole === 'coordinator') {
        return res.status(403).json({
          success: false,
          message: "Cannot create super_coordinator or coordinator"
        });
      }
    } else {
      return res.status(403).json({
        success: false,
        message: "Insufficient permissions to create users"
      });
    }

    req.body.created_by = creatorId;
    next();

  } catch (error) {
    console.error("Permission check error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error during permission check"
    });
  }
};

const checkCoordinatorPermission = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?._id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found"
      });
    }

    if (user.role !== 'super_coordinator' && user.role !== 'coordinator') {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only super_coordinator and coordinator roles are allowed"
      });
    }

    next();

  } catch (error) {
    console.error("Permission check error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error during permission check"
    });
  }
};

const checkSuperCoordinatorPermission = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?._id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found"
      });
    }

    if (user.role !== 'super_coordinator') {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only super_coordinator role is allowed"
      });
    }

    next();

  } catch (error) {
    console.error("Permission check error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error during permission check"
    });
  }
};

const checkDoctorPermission = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?._id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found"
      });
    }

    if (user.role !== 'doctor') {
      return res.status(403).json({
        success: false,
        message: "Access denied. Only doctors are allowed"
      });
    }

    next();

  } catch (error) {
    console.error("Permission check error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error during permission check"
    });
  }
};

export { ROLE_PERMISSIONS, ROLE_HIERARCHY, checkUserCreationPermission, checkCoordinatorPermission, checkSuperCoordinatorPermission, checkDoctorPermission };
