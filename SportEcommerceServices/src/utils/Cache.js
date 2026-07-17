const redis = require("../config/Redis");

const getCache = async (key) => {
  try {
    if (!redis.isOpen) {
      return null;
    }

    const cached = await redis.get(key);

    if (!cached) {
      return null;
    }

    return JSON.parse(cached);
  } catch (error) {
    console.error("Get cache error:", error);
    return null;
  }
};

const setCache = async (key, value, ttlSeconds = 300) => {
  try {
    if (!redis.isOpen) {
      return;
    }

    await redis.setEx(key, ttlSeconds, JSON.stringify(value));
  } catch (error) {
    console.error("Set cache error:", error);
  }
};

const deleteCache = async (key) => {
  try {
    if (!redis.isOpen) {
      return;
    }

    await redis.del(key);
  } catch (error) {
    console.error("Delete cache error:", error);
  }
};

module.exports = {
  getCache,
  setCache,
  deleteCache,
};
