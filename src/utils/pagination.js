const Joi = require("joi");

const paginationQuerySchema = {
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20)
};

const getPagination = (query = {}) => {
    const page = query.page || 1;
    const limit = query.limit || 20;

    return {
        page,
        limit,
        skip: (page - 1) * limit
    };
};

const buildPaginationMeta = ({ page, limit, total }) => ({
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    hasNext: page * limit < total,
    hasPrev: page > 1
});

module.exports = {
    paginationQuerySchema,
    getPagination,
    buildPaginationMeta
};
