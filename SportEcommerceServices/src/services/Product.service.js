const Product = require("../models/Product.model");
const Category = require("../models/Category.model");

const createProduct = async (newProduct) => {
  const {
    product_title,
    product_category,
    product_brand,
    product_img,
    product_description,
    product_display,
    product_famous,
    product_rate,
    product_percent_discount,
    colors,
  } = newProduct;

  let product_price = 0;
  let product_countInStock = 0;

  const allPrices = colors.flatMap((color) =>
    color.variants.map((variant) => Number(variant.variant_price)),
  );

  product_price = allPrices.length > 0 ? Math.min(...allPrices) : 0;

  product_countInStock = colors.reduce((acc, color) => {
    return (
      acc +
      color.variants.reduce(
        (sum, variant) => sum + Number(variant.variant_countInStock),
        0,
      )
    );
  }, 0);

  const newProductData = {
    product_title,
    product_category,
    product_description,
    product_display,
    product_famous,
    product_rate,
    product_brand,
    product_img,
    product_percent_discount,
    colors,
    product_price,
    product_countInStock,
  };

  const newProductInstance = await Product.create(newProductData);
  if (newProductInstance) {
    return {
      EC: 0,
      EM: "Tạo sản phẩm mới thành công",
      data: newProductInstance,
    };
  }
};

const updateProduct = async (productId, updatedProduct) => {
  const existingProduct = await Product.findById(productId);

  if (!existingProduct) {
    return {
      EC: 1,
      EM: "Không tìm thấy sản phẩm",
      data: [],
    };
  }

  let updateData = { ...updatedProduct };

if (updateData.colors) {
  const validPrices = updateData.colors
    .flatMap((color) =>
      (color.variants || []).map((variant) =>
        Number(variant.variant_price)
      )
    )
    .filter((price) => !Number.isNaN(price) && price > 0);

  updateData.product_price =
    validPrices.length > 0
      ? Math.min(...validPrices)
      : existingProduct.product_price;

  const countInStockOfEachColor = updateData.colors.map((color) =>
    (color.variants || []).reduce((sum, variant) => {
      const countInStock = variant._doc
        ? Number(variant._doc.variant_countInStock)
        : Number(variant.variant_countInStock);

      return sum + (countInStock || 0);
    }, 0)
  );

  updateData.product_countInStock = countInStockOfEachColor.reduce(
    (sum, count) => sum + count,
    0
  );
}

  const updatedProductInstance = await Product.findByIdAndUpdate(
    productId,
    updateData,
    { new: true, runValidators: true },
  );

  if (updatedProductInstance) {
    return {
      EC: 0,
      EM: "Cập nhật sản phẩm thành công",
      data: updatedProductInstance,
    };
  } else {
    return {
      EC: 2,
      EM: "Cập nhật sản phẩm thất bại",
      data: [],
    };
  }
};

const getDetailsProduct = async (id) => {
  const product = await Product.findById(id).populate("product_category");

  if (!product) {
    return {
      EC: 1,
      EM: "Không tìm thấy sản phẩm",
      data: [],
    };
  }

  return {
    EC: 0,
    EM: "Lấy chi tiết sản phẩm thành công",
    data: product,
  };
};

const deleteProduct = async (id) => {
  const product = await Product.findById(id);

  if (!product) {
    return {
      EC: 1,
      EM: "Không tìm thấy sản phẩm",
      data: [],
    };
  }

  await product.deleteOne();

  return {
    EC: 0,
    EM: "Xóa sản phẩm thành công",
    data: [],
  };
};

const toArray = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  return [value];
};

const allowedProductSortFields = [
  "createdAt",
  "updatedAt",
  "product_price",
  "product_selled",
  "product_rate",
  "product_title",
];

const escapeRegex = (value = "") => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

const toTypeRegexArray = (values) => {
  return toArray(values)
    .filter(Boolean)
    .map((value) => new RegExp(`^${escapeRegex(String(value).trim())}$`, "i"));
};

const buildEmptyProductPage = (currentPage, pageSize) => {
  return {
    EC: 0,
    EM: "Lấy danh sách sản phẩm thành công",
    data: {
      products: [],
      pagination: {
        page: currentPage,
        limit: pageSize,
        totalItems: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
    },
  };
};

const getAllProduct = async (filters = {}) => {
  const {
    page = 1,
    limit = 12,
    sort = "createdAt:desc",
    keyword,
    type,
    price_min,
    price_max,
    stock_status,
  } = filters;

  const currentPage = Math.max(parseInt(page, 10) || 1, 1);
  const pageSize = Math.min(Math.max(parseInt(limit, 10) || 12, 1), 100);
  const skip = (currentPage - 1) * pageSize;

  let query = {};

  let genderFilter = toArray(filters.category_gender);

  if (genderFilter.length === 0) {
    genderFilter = ["Nam", "Nữ", "Unisex"];
  }

  const categoryArray = toArray(filters.category);
  const subArray = toArray(filters.category_sub);
  const colorArray = toArray(filters.product_color);
  const brandArray = toArray(filters.product_brand);

  const hasCategoryFilter =
    genderFilter.length !== 3 ||
    categoryArray.length > 0 ||
    subArray.length > 0;

  let categoryIds = [];

  console.log("genderFilter:", genderFilter);
  console.log("categoryArray:", categoryArray);
  console.log("subArray:", subArray);

  if (subArray.length > 0) {
    let parentIds = [];

    if (categoryArray.length > 0) {
      const parentCategories = await Category.find({
        category_type: {
          $in: toTypeRegexArray(categoryArray),
        },
        category_gender: {
          $in: genderFilter,
        },
      })
        .select("_id category_type category_gender")
        .lean();

      parentIds = parentCategories.map((parent) => parent._id);

      console.log("parentCategories:", parentCategories);
    }

    const subQuery = {
      category_type: {
        $in: toTypeRegexArray(subArray),
      },
    };

    if (parentIds.length > 0) {
      subQuery.category_parent_id = {
        $in: parentIds,
      };
    } else {
      subQuery.category_gender = {
        $in: genderFilter,
      };
    }

    const subCategories = await Category.find(subQuery)
      .select("_id category_type category_gender category_parent_id")
      .lean();

    console.log("subQuery:", subQuery);
    console.log("subCategories:", subCategories);

    categoryIds = subCategories.map((sub) => sub._id);
  } else if (categoryArray.length > 0) {
    const parentCategories = await Category.find({
      category_type: {
        $in: toTypeRegexArray(categoryArray),
      },
      category_gender: {
        $in: genderFilter,
      },
    })
      .select("_id category_type category_gender")
      .lean();

    const parentIds = parentCategories.map((parent) => parent._id);

    const childCategories =
      parentIds.length > 0
        ? await Category.find({
            category_parent_id: {
              $in: parentIds,
            },
          })
            .select("_id category_type category_gender category_parent_id")
            .lean()
        : [];

    categoryIds = [
      ...parentIds,
      ...childCategories.map((child) => child._id),
    ];

    console.log("parentCategories:", parentCategories);
    console.log("childCategories:", childCategories);
  } else if (genderFilter.length !== 3) {
    const parentCategories = await Category.find({
      category_gender: {
        $in: genderFilter,
      },
    })
      .select("_id category_type category_gender")
      .lean();

    const parentIds = parentCategories.map((parent) => parent._id);

    const childCategories =
      parentIds.length > 0
        ? await Category.find({
            category_parent_id: {
              $in: parentIds,
            },
          })
            .select("_id category_type category_gender category_parent_id")
            .lean()
        : [];

    categoryIds = [
      ...parentIds,
      ...childCategories.map((child) => child._id),
    ];

    console.log("gender parentCategories:", parentCategories);
    console.log("gender childCategories:", childCategories);
  }

  if (hasCategoryFilter) {
    const uniqueCategoryIds = [
      ...new Set(categoryIds.map((id) => id.toString())),
    ];

    if (uniqueCategoryIds.length === 0) {
      console.log("Không tìm thấy category phù hợp, trả về danh sách rỗng");
      return buildEmptyProductPage(currentPage, pageSize);
    }

    query.product_category = {
      $in: uniqueCategoryIds,
    };
  }

  if (price_min || price_max) {
    query.product_price = {};

    if (price_min) {
      query.product_price.$gte = Number(price_min);
    }

    if (price_max) {
      query.product_price.$lte = Number(price_max);
    }
  }

  if (colorArray.length > 0) {
    query["colors.color_name"] = {
      $in: colorArray,
    };
  }

  if (brandArray.length > 0) {
    query.product_brand = {
      $in: brandArray,
    };
  }

  if (keyword && keyword.trim()) {
    query.product_title = {
      $regex: keyword.trim(),
      $options: "i",
    };
  }

  if (type === "famous") {
    query.product_famous = true;
  }

  if (type === "selled") {
    query.product_selled = {
      $gte: 10,
    };
  }

  if (type === "new") {
    const now = Date.now();
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

    query.createdAt = {
      ...(query.createdAt || {}),
      $gte: new Date(now - SEVEN_DAYS),
    };
  }

  if (stock_status === "Hết hàng") {
    query.product_countInStock = 0;
  }

  if (stock_status === "Cần nhập") {
    query.product_countInStock = {
      $gt: 0,
      $lt: 10,
    };
  }

  if (stock_status === "Còn hàng") {
    query.product_countInStock = {
      $gte: 10,
    };
  }

  const [sortField, sortDirection] = sort.split(":");

  const finalSortField = allowedProductSortFields.includes(sortField)
    ? sortField
    : "createdAt";

  const finalSortDirection = sortDirection === "asc" ? 1 : -1;

  const sortOption = {
    [finalSortField]: finalSortDirection,
    _id: -1,
  };

  console.log("final product query:", query);
  console.log("pagination debug:", {
    currentPage,
    pageSize,
    skip,
  });

  const [products, totalItems] = await Promise.all([
    Product.find(query)
      .populate("product_category")
      .sort(sortOption)
      .skip(skip)
      .limit(pageSize)
      .lean(),

    Product.countDocuments(query),
  ]);

  const totalPages = Math.ceil(totalItems / pageSize);

  return {
    EC: 0,
    EM: "Lấy danh sách sản phẩm thành công",
    data: {
      products,
      pagination: {
        page: currentPage,
        limit: pageSize,
        totalItems,
        totalPages,
        hasNextPage: currentPage < totalPages,
        hasPrevPage: currentPage > 1,
      },
    },
  };
};

module.exports = {
  createProduct,
  updateProduct,
  getDetailsProduct,
  deleteProduct,
  getAllProduct,
};
