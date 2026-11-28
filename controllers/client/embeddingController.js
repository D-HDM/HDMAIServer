// ====================================================================================================
// HDM AI Server — Embedding Controller
// POST /api/v1/embedding → raw embed via Python
// ====================================================================================================

const usageService = require('../../services/usageService');
const embeddingService = require('../../services/embeddingService');

const embed = async (req, res) => {
  try {
    const { input, input_type } = req.body;
    const projectKey = req.projectKey;

    if (!Array.isArray(input) || input.length === 0) {
      return res.status(400).json({
        success: false,
        error: '`input` must be a non-empty array of strings.',
      });
    }

    const result = await embeddingService.embed(input, input_type || 'document');

    await usageService.log({
      userId: projectKey?.userId || null,
      module: 'embedding',
      provider: 'Voyage',
      endpoint: '/embedding',
      model: result.model,
      tokensUsed: result.tokens_used || 0,
      status: 'success',
    });

    res.json({
      success: true,
      data: {
        model: result.model,
        dimensions: result.dimensions,
        embeddings: result.embeddings,
        tokens_used: result.tokens_used || 0,
      },
    });
  } catch (err) {
    console.error('Embedding failed:', err.message);

    await usageService.log({
      userId: req.projectKey?.userId || null,
      module: 'embedding',
      provider: 'Voyage',
      endpoint: '/embedding',
      tokensUsed: 0,
      status: 'error',
      errorMessage: err.message,
    });

    res.status(err.statusCode || 500).json({
      success: false,
      error: err.message || 'Embedding service unavailable.',
    });
  }
};

module.exports = { embed };