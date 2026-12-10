/**
 * Central export point for all database models
 */

// User & Auth Models
export type { IUser } from './authModel.js';
export { User } from './authModel.js';

// Hospital Model
export type { IHospital } from './hospitalModel.js';
export { Hospital } from './hospitalModel.js';

// Doctor Model
export { default as Doctor } from './doctorModel.js';

// Patient/Case Model (Workflow Layer)
export { default as Patient } from './patientModel.js';

// DICOM/PACS Models (Image Storage Layer)
export type { IDicomPatient } from './dicomPatientModel.js';
export { DicomPatient } from './dicomPatientModel.js';
export type { IDicomCase } from './dicomCaseModel.js';
export { DicomCase } from './dicomCaseModel.js';
export type { IDicomSeries } from './dicomSeriesModel.js';
export { DicomSeries } from './dicomSeriesModel.js';
export type { IDicomInstance } from './dicomInstanceModel.js';
export { DicomInstance } from './dicomInstanceModel.js';
export type { INote } from './noteModel.js';
export { Note } from './noteModel.js';
export type { IReport } from './dicomReportModel.js';
export { Report } from './dicomReportModel.js';
export type { ICaseShareLink } from './caseShareLinkModel.js';
export { CaseShareLink } from './caseShareLinkModel.js';
// Legacy PACS Model (kept for reference/migration)
export { default as PacImages } from './pacImagesModel.js';

// Automation
export type { IAutomationRule } from './automationRuleModel.js';
export { AutomationRule } from './automationRuleModel.js';

// Notifications
export type { INotification, NotificationType } from './notificationModel.js';
export { Notification } from './notificationModel.js';

