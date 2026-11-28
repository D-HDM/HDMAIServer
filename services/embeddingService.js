// ====================================================================================================
// HDM AI Server — Embedding Service
// Wraps Python /v1/embedding | Optional store + search helpers for MERN-internal use
// ====================================================================================================

const crypto = require('crypto');
const config = require('../config');
const pythonClient = require('./pythonClient');
const Embedding = require('../models/Embedding');

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const embeddingService = {
  // ------------------------------------------------------------------------------------------------
  // Embed plain text via Python
  // ------------------------------------------------------------------------------------------------
  async embed(texts, inputType = 'document') {
    if (!config.embedding.enabled) {
      throw Object.assign(new Error('Embedding is disabled.'), { statusCode: 503 });
    }
    if (!Array.isArray(texts) || texts.length === 0) {
      throw Object.assign(new Error('`input` must be a non-empty array of strings.'), { statusCode: 400 });
    }
    if (texts.length > config.embedding.maxBatchSize) {
      throw Object.assign(
        new Error(`Max ${config.embedding.maxBatchSize} inputs per request.`),
        { statusCode: 400 }
      );
    }

    const payload = { input: texts, input_type: inputType };
    const body = await pythonClient.post('/v1/embedding', payload);

    if (!body || body.success === false) {
      const msg = body?.error?.message || 'Embedding failed.';
      throw Object.assign(new Error(msg), { statusCode: 502 });
    }

    return body.data; // { model, dimensions, embeddings, tokens_used, metadata }
  },

  // ------------------------------------------------------------------------------------------------
  // Embed + upsert (for RAG ingest). Skips re-embedding if text unchanged.
  // ------------------------------------------------------------------------------------------------
  async store({ userId, projectKeyId, sourceType, sourceId, text, metadata = {} }) {
    if (!text || !text.trim()) {
      throw Object.assign(new Error('`text` is required.'), { statusCode: 400 });
    }

    const hash = sha256(text);

    const existing = await Embedding.findOne({ sourceType, sourceId }).lean();
    if (existing && existing.textHash === hash) {
      return { skipped: true, embeddingId: existing._id, dimensions: existing.dimensions };
    }

    const result = await this.embed([text], 'document');
    const vector = result.embeddings[0];

    if (!vector || vector.length !== config.embedding.dimensions) {
      throw Object.assign(
        new Error(`Vector dimension mismatch (got ${vector?.length}, expected ${config.embedding.dimensions}).`),
        { statusCode: 502 }
      );
    }

    const doc = await Embedding.findOneAndUpdate(
      { sourceType, sourceId },
      {
        $set: {
          userId: userId || null,
          projectKeyId: projectKeyId || null,
          text,
          textHash: hash,
          vector,
          model: result.model,
          dimensions: result.dimensions,
          inputType: 'document',
          metadata,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return {
      skipped: false,
      embeddingId: doc._id,
      dimensions: result.dimensions,
      tokens_used: result.tokens_used || 0,
    };
  },

  // ------------------------------------------------------------------------------------------------
  // Embed query + Atlas $vectorSearch, return hits
  // ------------------------------------------------------------------------------------------------
  async search({ query, limit = 10, numCandidates = 100, filter = {} }) {
    if (!query || !query.trim()) {
      throw Object.assign(new Error('`query` is required.'), { statusCode: 400 });
    }

    const result = await this.embed([query], 'query');
    const queryVector = result.embeddings[0];

    const pipeline = [
      {
        $vectorSearch: {
          index: config.embedding.indexName,
          path: 'vector',
          queryVector,
          numCandidates,
          limit,
          ...(Object.keys(filter).length ? { filter } : {}),
        },
      },
      {
        $project: {
          _id: 1,
          sourceType: 1,
          sourceId: 1,
          text: 1,
          metadata: 1,
          userId: 1,
          projectKeyId: 1,
          model: 1,
          dimensions: 1,
          score: { $meta: 'vectorSearchScore' },
        },
      },
    ];

    const hits = await Embedding.aggregate(pipeline);

    return {
      query,
      dimensions: result.dimensions,
      tokens_used: result.tokens_used || 0,
      hits: hits.map((h) => ({
        embeddingId: h._id,
        sourceType: h.sourceType,
        sourceId: h.sourceId,
        text: h.text,
        metadata: h.metadata,
        score: h.score,
      })),
    };
  },
};

module.exports = embeddingService;