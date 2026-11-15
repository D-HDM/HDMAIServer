const axios = require('axios');
const config = require('../../config');
const usageService = require('../../services/usageService');

const MAX_IMAGES = 3;

const vision = async (req, res, next) => {
  try {
    const { image, images, prompt, system_prompt, messages, temperature, max_tokens } = req.body;
    const projectKey = req.projectKey;

    let imageList = [];
    if (Array.isArray(images)) imageList = images.filter(Boolean);
    if (image) imageList.unshift(image);

    if (imageList.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Provide `image` or `images`.',
      });
    }
    if (imageList.length > MAX_IMAGES) {
      return res.status(400).json({
        success: false,
        error: `Max ${MAX_IMAGES} images per request.`,
      });
    }

    const payload = {
      user_id: projectKey.userId?.toString() || 'external',
      prompt: prompt || 'Describe this image.',
      temperature: temperature ?? 0.7,
      max_tokens: max_tokens ?? 2048,
    };
    if (imageList.length === 1) payload.image = imageList[0];
    else payload.images = imageList;
    if (system_prompt) payload.system_prompt = system_prompt;
    if (Array.isArray(messages)) payload.messages = messages;

    const response = await axios.post(
      `${config.pythonAiUrl}/v1/vision`,
      payload,
      {
        timeout: 90000,
        headers: { 'X-Internal-Secret': config.internalApiSecret },
      }
    );

    const body = response.data?.data || response.data;
    const reply = body.reply || 'No response.';
    const tokens = body.tokens_used || 0;

    if (projectKey) {
      projectKey.totalRequests += 1;
      projectKey.tokensUsed += tokens;
      projectKey.lastUsed = new Date();
      await projectKey.save();
    }

    await usageService.log({
      userId: projectKey?.userId || null,
      module: 'vision',
      provider: 'HDM AI',
      endpoint: '/vision',
      model: body.model || 'HDM Nova',
      tokensUsed: tokens,
      status: 'success',
    });

    res.json({
      success: true,
      data: {
        reply,
        model: body.model || 'HDM Nova',
        tokens_used: tokens,
        provider: body.provider || 'HDM AI',
        images_processed: imageList.length,
      },
    });
  } catch (err) {
    console.error('Vision failed:', err.message);

    await usageService.log({
      userId: req.projectKey?.userId || null,
      module: 'vision',
      provider: 'HDM AI',
      endpoint: '/vision',
      tokensUsed: 0,
      status: 'error',
      errorMessage: err.message,
    });

    const pyErr = err.response?.data?.error?.message || err.response?.data?.detail;
    res.status(err.response?.status || 500).json({
      success: false,
      error: pyErr || 'Vision engine unavailable.',
    });
  }
};

module.exports = { vision };