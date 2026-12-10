import mongoose, { Schema, Document } from "mongoose";

export interface IDicomInstance extends Document {
  instance_uid: string;
  series_id: mongoose.Types.ObjectId;

  instance_number?: number;

  storage: {
    bucket: string;
    key: string;
  };

  // Renderability
  is_renderable: boolean;
  non_renderable_reason?: string;

  // Image geometry
  rows?: number;
  columns?: number;
  pixel_spacing?: number[];                 // [row, col]
  slice_thickness?: number;

  image_position_patient?: number[];        // [x, y, z]
  image_orientation_patient?: number[];     // 6 values
  slice_location?: number;

  // Sorting
  z_index?: number;
  sort_key?: number;

  // Pixel format
  samples_per_pixel?: number;
  photometric_interpretation?: string;
  bits_allocated?: number;
  bits_stored?: number;
  high_bit?: number;
  pixel_representation?: number;

  // Intensity transform
  rescale_slope?: number;
  rescale_intercept?: number;
  rescale_type?: string;
  window_center?: number;
  window_width?: number;

  // Compression
  transfer_syntax_uid?: string;

  // Meta
  modality?: string;
  body_part_examined?: string;

  // Spatial alignment
  frame_of_reference_uid?: string;

  // Multi-frame support
  number_of_frames?: number;

  // Debug / capability
  sop_class_uid?: string;

  createdAt?: Date;
  updatedAt?: Date;
}

const dicomInstanceSchema = new Schema<IDicomInstance>(
  {
    instance_uid: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    series_id: {
      type: Schema.Types.ObjectId,
      ref: "DicomSeries",
      required: true,
      index: true,
    },

    instance_number: Number,

    storage: {
      bucket: { type: String, required: true },
      key: { type: String, required: true },
    },

    // Renderability
    is_renderable: {
      type: Boolean,
      required: true,
      default: false,
    },
    non_renderable_reason: String,

    // Geometry
    rows: Number,
    columns: Number,

    pixel_spacing: {
      type: [Number],
      validate: {
        validator: (v: number[]) => !v || v.length === 2,
        message: "pixel_spacing must have exactly 2 values",
      },
    },

    slice_thickness: Number,

    image_position_patient: {
      type: [Number],
      validate: {
        validator: (v: number[]) => !v || v.length === 3,
        message: "image_position_patient must have 3 values",
      },
    },

    image_orientation_patient: {
      type: [Number],
      validate: {
        validator: (v: number[]) => !v || v.length === 6,
        message: "image_orientation_patient must have 6 values",
      },
    },

    slice_location: Number,

    // Sorting
    z_index: Number,
    sort_key: Number,

    // Pixel format
    samples_per_pixel: Number,
    photometric_interpretation: {
      type: String,
      uppercase: true,
    },
    bits_allocated: Number,
    bits_stored: Number,
    high_bit: Number,
    pixel_representation: {
      type: Number,
      enum: [0, 1],
    },

    // Intensity
    rescale_slope: { type: Number, default: 1 },
    rescale_intercept: { type: Number, default: 0 },
    rescale_type: String,
    window_center: Number,
    window_width: Number,

    // Compression
    transfer_syntax_uid: String,

    // Meta
    modality: String,
    body_part_examined: String,

    // Spatial alignment
    frame_of_reference_uid: {
      type: String,
      index: true,
    },

    // Multi-frame support
    number_of_frames: {
      type: Number,
      default: 1,
    },

    // Debug / capability
    sop_class_uid: {
      type: String,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: "dicom_instances",
  }
);

// Indexes
dicomInstanceSchema.index({ series_id: 1, sort_key: 1 });
dicomInstanceSchema.index({ "storage.key": 1 });

export const DicomInstance = mongoose.model<IDicomInstance>(
  "Instance",
  dicomInstanceSchema
);
