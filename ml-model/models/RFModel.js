const mongoose = require('mongoose');

/**
 * RFModel — stores a Logistic Regression trained to match RF predictions.
 *
 * Instead of trying to serialize sklearn's RF tree structure (which loses
 * the leaf value arrays), we train a LR on the RF's predictions and store
 * the resulting weight matrix + StandardScaler params here.
 *
 * Inference: x_scaled = (x - mean) / std  →  z = coef · x_scaled + intercept
 *            class = argmax(softmax(z))
 */
const rfModelSchema = new mongoose.Schema({
  version:           { type: String, required: true, unique: true },

  // Feature info
  feature_names:     [String],       // ordered list matching coef columns
  n_features:        Number,

  // StandardScaler params
  scaler_mean:       [Number],       // length = n_features
  scaler_std:        [Number],       // length = n_features

  // LR weights
  coef:              [[Number]],     // [n_classes][n_features]
  intercept:         [Number],       // [n_classes]

  // Class mapping
  classes:           [Number],       // [0, 1, 2]
  class_names:       [String],       // ['low', 'medium', 'high']

  // Categorical encoding maps
  family_income_map: { type: mongoose.Schema.Types.Mixed, default: { low: 0, medium: 1, high: 2 } },
  parent_edu_map:    { type: mongoose.Schema.Types.Mixed, default: { none: 0, high_school: 1, bachelor: 2, master: 3, phd: 4 } },

  // Metadata
  training_accuracy: Number,
  trained_on_samples: Number,
  is_active:         { type: Boolean, default: true },
  trained_at:        { type: Date,    default: Date.now },
  notes:             { type: String,  default: '' },
});

module.exports = mongoose.models.RFModel || mongoose.model('RFModel', rfModelSchema);