// ====================================================================================================
// HDM AI Server — Embedding Model
// Stores vectors + metadata for RAG / Atlas vector search
// ====================================================================================================

const mongoose = require('mongoose');
const config = require('../config');

const embeddingSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true, default: null },
    projectKeyId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProjectKey', index: true, default: null },

    // What this vector represents
    sourceType: { type: String, required: true, index: true }, // 'document' | 'message' | 'custom'
    sourceId: { type: String, required: true, index: true },
    text: { type: String, required: true },
    textHash: { type: String, required: true, index: true }, // sha256 of text — dedupe/re-embed guard

    // Vector
    vector: { type: [Number], required: true },
    model: { type: String, default: config.embedding.defaultModel },
    dimensions: { type: Number, default: config.embedding.dimensions },
    inputType: { type: String, enum: ['document', 'query'], default: 'document' },

    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

// One vector per (sourceType, sourceId) — updates replace, not duplicate
embeddingSchema.index({ sourceType: 1, sourceId: 1 }, { unique: true });

module.exports = mongoose.model('Embedding', embeddingSchema);