const Order = require("../models/Order.model");
const Product = require("../models/Product.model");
const Discount = require("../models/Discount.model");
const User = require("../models/User.model");
const Cart = require("../models/Cart.model");
const { createNotificationForUser } = require("./Notification.service");
const {
  createPaymentService,
  checkPaymentIsCancelService,
} = require("./Payment.service");
const { logActivityHistory } = require("./LoginHistory.service");
const mongoose = require("mongoose");
const { getCache, setCache } = require("../utils/Cache");

const createServiceError = (result) => {
  const error = new Error(result.EM || "Có lỗi xảy ra");
  error.EC = result.EC || 500;
  error.EM = result.EM || "Có lỗi xảy ra";
  return error;
};

const validateCreateOrderInput = (newOrder) => {
  const { shipping_address, products, order_payment_method } = newOrder;

  if (!shipping_address) {
    return { EC: 2, EM: "Địa chỉ là bắt buộc" };
  }

  if (!shipping_address.name?.trim()) {
    return { EC: 2, EM: "Tên người nhận là bắt buộc" };
  }

  if (!shipping_address.phone?.trim()) {
    return { EC: 2, EM: "Số điện thoại là bắt buộc" };
  }

  if (!order_payment_method) {
    return { EC: 3, EM: "Phương thức thanh toán là bắt buộc" };
  }

  if (!products || !Array.isArray(products) || products.length === 0) {
    return { EC: 1, EM: "Yêu cầu phải có sản phẩm" };
  }

  return { EC: 0 };
};

const groupOrderItems = (products = []) => {
  const map = new Map();

  for (const item of products) {
    const quantity = Number(item.quantity);

    if (!Number.isInteger(quantity) || quantity <= 0) {
      return {
        EC: 1,
        EM: "Số lượng sản phẩm không hợp lệ",
      };
    }

    if (!item.product_id || !item.color_name || !item.variant_name) {
      return {
        EC: 1,
        EM: "Thông tin sản phẩm không hợp lệ",
      };
    }

    const key = `${item.product_id}_${item.color_name}_${item.variant_name}`;

    if (!map.has(key)) {
      map.set(key, {
        product_id: item.product_id,
        color_name: item.color_name,
        variant_name: item.variant_name,
        product_order_type: item.product_order_type || "default",
        quantity: 0,
      });
    }

    map.get(key).quantity += quantity;
  }

  return {
    EC: 0,
    data: [...map.values()],
  };
};

const reserveStockForItem = async (item, session) => {
  const product = await Product.findById(item.product_id).session(session);

  if (!product) {
    return {
      EC: 2,
      EM: `Không tìm thấy sản phẩm: ${item.product_id}`,
    };
  }

  const color = product.colors.find((c) => c.color_name === item.color_name);

  if (!color) {
    return {
      EC: 3,
      EM: `Không tìm thấy màu sản phẩm: ${item.color_name}`,
    };
  }

  const variant = color.variants.find(
    (v) => v.variant_size === item.variant_name,
  );

  if (!variant) {
    return {
      EC: 4,
      EM: `Không tìm thấy size sản phẩm: ${item.variant_name}`,
    };
  }

  const quantity = Number(item.quantity);

  if (variant.variant_countInStock < quantity) {
    return {
      EC: 5,
      EM: `Sản phẩm ${product.product_title} không đủ hàng`,
    };
  }

  const updateResult = await Product.updateOne(
    {
      _id: product._id,
      colors: {
        $elemMatch: {
          color_name: item.color_name,
          variants: {
            $elemMatch: {
              variant_size: item.variant_name,
              variant_countInStock: {
                $gte: quantity,
              },
            },
          },
        },
      },
    },
    {
      $inc: {
        "colors.$[color].variants.$[variant].variant_countInStock": -quantity,
        product_countInStock: -quantity,
      },
    },
    {
      session,
      arrayFilters: [
        {
          "color.color_name": item.color_name,
        },
        {
          "variant.variant_size": item.variant_name,
          "variant.variant_countInStock": {
            $gte: quantity,
          },
        },
      ],
    },
  );

  if (updateResult.modifiedCount !== 1) {
    return {
      EC: 5,
      EM: `Sản phẩm ${product.product_title} không đủ hàng`,
    };
  }

  return {
    EC: 0,
    data: {
      product_id: product._id,
      product_name: product.product_title,
      quantity,
      color: item.color_name,
      variant: item.variant_name,
      product_order_type: item.product_order_type || "default",
      product_price: Number(variant.variant_price) * quantity,
      category_id: product.product_category || product.category_id,
    },
    reserved: {
      product_id: product._id,
      color_name: item.color_name,
      variant_name: item.variant_name,
      quantity,
    },
  };
};

// const createOrder = async (newOrder, user_id) => {
//   const {
//     shipping_address,
//     products,
//     order_payment_method,
//     order_note,
//     discount_ids,
//   } = newOrder;

//   const validationResult = validateCreateOrderInput(newOrder);

//   if (validationResult.EC !== 0) {
//     return validationResult;
//   }

//   let delivery_fee = 50000;
//   let order_total_price = 0;
//   const groupedResult = groupOrderItems(products);

//   if (groupedResult.EC !== 0) {
//     return groupedResult;
//   }

//   const groupedProducts = groupedResult.data;

//   const orderProducts = [];
//   const reservedItems = [];

//   try {
//     for (const item of groupedProducts) {
//       const reserveResult = await reserveStockForItem(item);

//       if (reserveResult.EC !== 0) {
//         await restoreReservedStock(reservedItems);
//         return reserveResult;
//       }

//       orderProducts.push(reserveResult.data);
//       reservedItems.push(reserveResult.reserved);
//     }
//   } catch (error) {
//     await restoreReservedStock(reservedItems);
//     throw error;
//   }

//   if (orderProducts.some((item) => item.EC)) {
//     return orderProducts.find((item) => item.EC);
//   }

//   order_total_price = orderProducts.reduce(
//     (total, item) => total + item.product_price,
//     0,
//   );

//   let discountUsed = [];
//   let totalDiscount = 0;
//   if (discount_ids?.length > 0) {
//     const discounts = await Discount.find({ _id: { $in: discount_ids } });

//     for (const discount of discounts) {
//       const now = new Date();
//       if (
//         discount.discount_start_day > now ||
//         discount.discount_end_day < now
//       ) {
//         continue;
//       }

//       if (order_total_price < discount.min_order_value) {
//         continue;
//       }

//       if (discount.discount_type === "product") {
//         totalDiscount = (discount.discount_number / 100) * order_total_price;
//       } else if (discount.discount_type === "shipping") {
//         delivery_fee -= (delivery_fee * discount.discount_number) / 100;
//         if (delivery_fee < 0) delivery_fee = 0;
//       }
//     }

//     await Discount.updateMany(
//       { _id: { $in: discount_ids } },
//       { $inc: { discount_amount: -1 } },
//     );
//   }

//   const order_total_final = order_total_price + delivery_fee - totalDiscount;

//   const estimatedDeliveryDate = new Date();
//   estimatedDeliveryDate.setDate(
//     estimatedDeliveryDate.getDate() + Math.floor(Math.random() * 5) + 3,
//   );

//   await User.updateOne(
//     { _id: user_id },
//     { $inc: { user_loyalty: order_total_final * 0.0001 } },
//     {
//       $pull: {
//         discounts: { $in: discountUsed },
//       },
//     },
//   );
//   const orderCode = Math.floor(Math.random() * 900000) + 100000; // Generate a random 6-digit order code

//   const newOrderData = new Order({
//     user_id,
//     shipping_address,
//     products: orderProducts,
//     discount_ids,
//     delivery_fee,
//     order_total_price,
//     order_total_discount: totalDiscount,
//     order_total_final,
//     order_payment_method,
//     order_note,
//     order_status: "Chờ xác nhận",
//     estimated_delivery_date: estimatedDeliveryDate,
//     is_feedback: false,
//     order_code: orderCode,
//   });

//   const savedOrder = await newOrderData.save();
//   let resultPayOS = null;
//   // tạo QR trước khi update cart
//   if (order_payment_method == "Paypal") {
//     const description = `Thanh toán đơn #${orderCode}`;
//     result = await createPaymentService(
//       orderCode,
//       order_total_final,
//       description,
//       orderProducts,
//       savedOrder._id.toString(),
//     );
//     if (result.EC === 0) {
//       resultPayOS = result.result;
//     } else {
//       return result;
//     }
//   }
//   if (user_id) {
//     await Cart.updateOne({ user_id: user_id }, { $set: { products: [] } });
//   }

//   return {
//     EC: 0,
//     EM: "Đơn hàng được tạo thành công",
//     data: {
//       ...savedOrder.toObject(),
//       resultPayOS,
//     },
//     cart: [],
//   };
// };

// const getAllOrder = async (orderStatus) => {
//   let filter = {};

//   if (orderStatus.toLowerCase() !== "all") {
//     const validStatuses = [
//       "Chờ xác nhận",
//       "Đang chuẩn bị hàng",
//       "Đang giao",
//       "Hoàn thành",
//       "Hoàn hàng",
//       "Hủy hàng",
//     ];

//     if (!validStatuses.includes(orderStatus)) {
//       return { EC: 1, EM: "Trạng thái đơn hàng không hợp lệ" };
//     }

//     filter.order_status = orderStatus;
//   }

//   const orders = await Order.find(filter);

//   return {
//     EC: 0,
//     EM: "Lấy danh sách đơn hàng thành công",
//     data: orders,
//   };
// };

// const getOrderByUser = async (userId, orderStatus) => {
//   if (!userId) {
//     return { EC: 1, EM: "Mã khách hàng là bắt buộc" };
//   }

//   const user = await User.findById(userId);
//   if (!user) {
//     return { EC: 2, EM: "Người dùng không tồn tại" };
//   }

//   let filter = { user_id: userId };

//   if (orderStatus && orderStatus.toLowerCase() !== "all") {
//     const validStatuses = [
//       "Chờ xác nhận",
//       "Đang chuẩn bị hàng",
//       "Đang giao",
//       "Hoàn thành",
//       "Hoàn hàng",
//       "Hủy hàng",
//     ];

//     if (!validStatuses.includes(orderStatus)) {
//       return { EC: 3, EM: "Trạng thái đơn hàng không hợp lệ" };
//     }

//     filter.order_status = orderStatus;
//   }

//   const orders = await Order.find(filter).populate("products.product_id");

//   return {
//     EC: 0,
//     EM: "Lấy danh sách đơn hàng thành công",
//     data: orders,
//   };
// };

const createOrder = async (newOrder, user_id) => {
  const {
    shipping_address,
    products,
    order_payment_method,
    order_note,
    discount_ids,
  } = newOrder;

  const validationResult = validateCreateOrderInput(newOrder);

  if (validationResult.EC !== 0) {
    return validationResult;
  }

  const session = await mongoose.startSession();

  let savedOrder = null;
  let resultPayOS = null;

  try {
    await session.withTransaction(async () => {
      let delivery_fee = 50000;
      let order_total_price = 0;

      const groupedResult = groupOrderItems(products);

      if (groupedResult.EC !== 0) {
        throw createServiceError(groupedResult);
      }

      const groupedProducts = groupedResult.data;
      const orderProducts = [];

      for (const item of groupedProducts) {
        const reserveResult = await reserveStockForItem(item, session);

        if (reserveResult.EC !== 0) {
          throw createServiceError(reserveResult);
        }

        orderProducts.push(reserveResult.data);
      }

      order_total_price = orderProducts.reduce(
        (total, item) => total + item.product_price,
        0,
      );

      let discountUsed = [];
      let totalDiscount = 0;

      if (discount_ids?.length > 0) {
        const user = await User.findById(user_id).session(session);

        if (!user) {
          const error = new Error("Người dùng không tồn tại");
          error.EC = 2;
          error.EM = "Người dùng không tồn tại";
          throw error;
        }

        const userDiscountIds = (user.discounts || []).map((id) =>
          id.toString(),
        );

        const validDiscountIds = discount_ids.filter((id) =>
          userDiscountIds.includes(id.toString()),
        );

        const now = new Date();

        const discounts = await Discount.find({
          _id: {
            $in: validDiscountIds,
          },
          discount_amount: {
            $gt: 0,
          },
          discount_start_day: {
            $lte: now,
          },
          discount_end_day: {
            $gte: now,
          },
        }).session(session);

        for (const discount of discounts) {
          if (order_total_price < discount.min_order_value) {
            continue;
          }

          let applied = false;

          if (discount.discount_type === "product") {
            const discountValue =
              (discount.discount_number / 100) * order_total_price;

            totalDiscount += discountValue;
            applied = true;
          }

          if (discount.discount_type === "shipping") {
            delivery_fee -= (delivery_fee * discount.discount_number) / 100;

            if (delivery_fee < 0) {
              delivery_fee = 0;
            }

            applied = true;
          }

          if (applied) {
            const updateDiscountResult = await Discount.updateOne(
              {
                _id: discount._id,
                discount_amount: {
                  $gt: 0,
                },
              },
              {
                $inc: {
                  discount_amount: -1,
                },
              },
              {
                session,
              },
            );

            if (updateDiscountResult.modifiedCount !== 1) {
              const error = new Error("Mã giảm giá đã hết lượt sử dụng");
              error.EC = 6;
              error.EM = "Mã giảm giá đã hết lượt sử dụng";
              throw error;
            }

            discountUsed.push(discount._id);
          }
        }

        if (totalDiscount > order_total_price) {
          totalDiscount = order_total_price;
        }
      }

      const order_total_final =
        order_total_price + delivery_fee - totalDiscount;

      const estimatedDeliveryDate = new Date();
      estimatedDeliveryDate.setDate(
        estimatedDeliveryDate.getDate() + Math.floor(Math.random() * 5) + 3,
      );

      if (user_id) {
        await User.updateOne(
          {
            _id: user_id,
          },
          {
            $inc: {
              user_loyalty: order_total_final * 0.0001,
            },
            $pull: {
              discounts: {
                $in: discountUsed,
              },
            },
          },
          {
            session,
          },
        );
      }

      const orderCode = Math.floor(Math.random() * 900000) + 100000;

      const newOrderData = {
        user_id,
        shipping_address,
        products: orderProducts,
        discount_ids: discountUsed,
        delivery_fee,
        order_total_price,
        order_total_discount: totalDiscount,
        order_total_final,
        order_payment_method,
        order_note,
        order_status: "Chờ xác nhận",
        estimated_delivery_date: estimatedDeliveryDate,
        is_feedback: false,
        order_code: orderCode,
      };

      const createdOrders = await Order.create([newOrderData], {
        session,
      });

      savedOrder = createdOrders[0];

      if (user_id) {
        await Cart.updateOne(
          {
            user_id,
          },
          {
            $set: {
              products: [],
            },
          },
          {
            session,
          },
        );
      }
    });

    // Tạm thời test COD trước.
    // Payment xử lý sau transaction.
    if (order_payment_method === "Paypal") {
      const description = `Thanh toán đơn #${savedOrder.order_code}`;

      const result = await createPaymentService(
        savedOrder.order_code,
        savedOrder.order_total_final,
        description,
        savedOrder.products,
        savedOrder._id.toString(),
      );

      if (result.EC === 0) {
        resultPayOS = result.result;
      } else {
        return result;
      }
    }

    return {
      EC: 0,
      EM: "Đơn hàng được tạo thành công",
      data: {
        ...savedOrder.toObject(),
        resultPayOS,
      },
      cart: [],
    };
  } catch (error) {
    console.error("createOrder transaction error:", error);

    return {
      EC: error.EC || 500,
      EM: error.EM || "Tạo đơn hàng thất bại",
    };
  } finally {
    await session.endSession();
  }
};

const validOrderStatuses = [
  "Chờ xác nhận",
  "Đang chuẩn bị hàng",
  "Đang giao",
  "Hoàn thành",
  "Hoàn hàng",
  "Hủy hàng",
  "Yêu cầu hoàn",
];

const allowedOrderSortFields = [
  "createdAt",
  "updatedAt",
  "order_total_final",
  "order_code",
  "order_status",
];

const getOrderList = async ({
  query = {},
  baseFilter = {},
  populateProducts = false,
}) => {
  const {
    page = 1,
    limit = 20,
    orderStatus = "all",
    keyword,
    from,
    to,
    is_paid,
    sort = "createdAt:desc",
  } = query;

  const currentPage = Math.max(parseInt(page, 10) || 1, 1);
  const pageSize = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
  const skip = (currentPage - 1) * pageSize;

  const filter = { ...baseFilter };

  if (orderStatus && orderStatus.toLowerCase() !== "all") {
    if (!validOrderStatuses.includes(orderStatus)) {
      return {
        EC: 1,
        EM: "Trạng thái đơn hàng không hợp lệ",
      };
    }

    filter.order_status = orderStatus;
  }

  if (is_paid === "true") {
    filter.is_paid = true;
  }

  if (is_paid === "false") {
    filter.is_paid = false;
  }

  if (from || to) {
    filter.createdAt = {};

    if (from) {
      filter.createdAt.$gte = new Date(from);
    }

    if (to) {
      const endDate = new Date(to);
      endDate.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = endDate;
    }
  }

  const [sortField, sortDirection] = sort.split(":");

  const finalSortField = allowedOrderSortFields.includes(sortField)
    ? sortField
    : "createdAt";

  const finalSortDirection = sortDirection === "asc" ? 1 : -1;

  const sortOption = {
    [finalSortField]: finalSortDirection,
    _id: -1,
  };

  const findQuery = Order.find(filter)
    .sort(sortOption)
    .skip(skip)
    .limit(pageSize);

  if (populateProducts) {
    findQuery.populate("products.product_id");
  }

  const [orders, totalItems] = await Promise.all([
    findQuery.lean(),
    Order.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(totalItems / pageSize);

  return {
    EC: 0,
    EM: "Lấy danh sách đơn hàng thành công",
    data: {
      orders,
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

const getAllOrder = async (query = {}) => {
  return getOrderList({
    query,
    baseFilter: {},
    populateProducts: false,
  });
};

const getOrderByUser = async (userId, query = {}) => {
  if (!userId) {
    return { EC: 1, EM: "Mã khách hàng là bắt buộc" };
  }

  const user = await User.findById(userId);
  if (!user) {
    return { EC: 2, EM: "Người dùng không tồn tại" };
  }

  return getOrderList({
    query,
    baseFilter: {
      user_id: userId,
    },
    populateProducts: true,
  });
};

const previewOrder = async (newOrder, userId) => {
  let {
    //user_id,
    shipping_address,
    products,
    order_status = "Chờ xác nhận",
    order_payment_method,
    order_note,
    discount_ids,
  } = newOrder;

  if (!products || !Array.isArray(products) || products.length === 0) {
    return { EC: 1, EM: "Danh sách sản phẩm là bắt buộc" };
  }

  let delivery_fee = 50000;
  let order_total_price = 0;

  const orderProducts = await Promise.all(
    products.map(async (item) => {
      const product = await Product.findById(item.product_id);
      if (!product)
        return { EC: 2, EM: `Không tìm thấy sản phẩm: ${item.product_id}` };

      const color = product.colors.find((c) => c._id.toString() === item.color);
      if (!color) {
        return { EC: 3, EM: `Không tìm thấy màu: ${item.color_id}` };
      }

      const variant = color.variants.find(
        (v) => v._id.toString() === item.variant,
      );
      if (!variant) {
        return { EC: 4, EM: `Không tìm thấy mẫu: ${item.variant_id}` };
      }

      if (variant.variant_countInStock < item.quantity) {
        return { EC: 5, EM: `Sản phẩm ${item.product_id} đã hết hàng` };
      }

      return {
        product_id: product._id,
        quantity: item.quantity,
        color: item.color,
        variant: item.variant,
        product_order_type: item.product_order_type || "default",
        product_price: variant.variant_price * item.quantity,
        category_id: product.category_id,
      };
    }),
  );

  const errorProduct = orderProducts.find((item) => item.EC);
  if (errorProduct) return errorProduct;

  order_total_price = orderProducts.reduce(
    (total, item) => total + item.product_price,
    0,
  );

  let totalDiscount = 0;
  if (discount_ids?.length > 0) {
    const discounts = await Discount.find({ _id: { $in: discount_ids } });

    for (const discount of discounts) {
      const now = new Date();
      if (
        discount.discount_start_day > now ||
        discount.discount_end_day < now
      ) {
        continue;
      }

      if (order_total_price < discount.min_order_value) {
        continue;
      }

      if (discount.discount_type === "product") {
        let discountableTotal = 0;
        orderProducts.forEach((item) => {
          if (
            discount.applicable_products.some((p) =>
              p.equals(item.product_id),
            ) ||
            discount.applicable_categories.some((c) =>
              c.equals(item.category_id),
            )
          ) {
            discountableTotal += item.product_price;
          }
        });

        if (discountableTotal > 0) {
          totalDiscount += (discountableTotal * discount.discount_number) / 100;
        }
      } else if (discount.discount_type === "shipping") {
        delivery_fee -= (delivery_fee * discount.discount_number) / 100;
        if (delivery_fee < 0) delivery_fee = 0;
      }
    }
  }

  const order_total_final = order_total_price + delivery_fee - totalDiscount;

  const estimatedDeliveryDate = new Date();
  estimatedDeliveryDate.setDate(
    estimatedDeliveryDate.getDate() + Math.floor(Math.random() * 5) + 3,
  );

  const previewOrder = {
    user_id: userId,
    products: orderProducts,
    delivery_fee,
    shipping_address,
    order_status,
    order_payment_method,
    order_note,
    discount_ids,
    order_total_price,
    order_total_final,
    order_total_discount: totalDiscount,
    estimated_delivery_date: estimatedDeliveryDate,
  };

  return {
    EC: 0,
    EM: "Xem trước đơn hàng thành công",
    data: previewOrder,
  };
};

const restoreStockForOrderProducts = async (products = [], session) => {
  for (const item of products) {
    const updateResult = await Product.updateOne(
      {
        _id: item.product_id,
        colors: {
          $elemMatch: {
            color_name: item.color,
            variants: {
              $elemMatch: {
                variant_size: item.variant,
              },
            },
          },
        },
      },
      {
        $inc: {
          "colors.$[color].variants.$[variant].variant_countInStock":
            item.quantity,
          product_countInStock: item.quantity,
        },
      },
      {
        session,
        arrayFilters: [
          {
            "color.color_name": item.color,
          },
          {
            "variant.variant_size": item.variant,
          },
        ],
      },
    );

    if (updateResult.modifiedCount !== 1) {
      const error = new Error(
        `Không thể hoàn kho cho sản phẩm ${item.product_id}`,
      );
      error.EC = 4;
      error.EM = "Lỗi khi hoàn hàng về kho";
      throw error;
    }
  }
};

const adjustProductSoldForOrderProducts = async (
  products = [],
  direction,
  session,
) => {
  const productQuantityMap = new Map();

  for (const item of products) {
    const productId = item.product_id.toString();
    const quantity = Number(item.quantity);

    productQuantityMap.set(
      productId,
      (productQuantityMap.get(productId) || 0) + quantity,
    );
  }

  for (const [productId, quantity] of productQuantityMap.entries()) {
    await Product.updateOne(
      {
        _id: productId,
      },
      {
        $inc: {
          product_selled: direction * quantity,
        },
      },
      {
        session,
      },
    );
  }
};

const updateStatus = async (
  orderId,
  status,
  currentUserId,
  currentUserRole,
  login_history_id,
  options = { bypassPermission: false },
) => {
  const session = await mongoose.startSession();

  let updateOrder = null;
  let currentStatus = null;
  let isAdmin = false;
  let isOwner = false;
  let orderBeforeUpdate = null;

  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);

      if (!order) {
        const error = new Error("Đơn hàng không tồn tại");
        error.EC = 1;
        error.EM = "Đơn hàng không tồn tại";
        throw error;
      }

      orderBeforeUpdate = order;

      isOwner = order.user_id.toString() === currentUserId;
      isAdmin = currentUserRole === "admin";
      currentStatus = order.order_status;

      const validStatuses = [
        "Chờ xác nhận",
        "Đang chuẩn bị hàng",
        "Đang giao",
        "Hoàn thành",
        "Hủy hàng",
        "Yêu cầu hoàn",
        "Hoàn hàng",
      ];

      if (!validStatuses.includes(status)) {
        const error = new Error("Invalid order status");
        error.EC = 2;
        error.EM = "Invalid order status";
        throw error;
      }

      const canUpdateOrderStatus = ({ currentStatus, newStatus, isOwner }) => {
        if (options.bypassPermission) return true;

        const disallowedTargets = ["Yêu cầu hoàn", "Hoàn hàng", "Hủy hàng"];

        if (isAdmin) {
          if (currentStatus === "Hoàn thành") return false;

          if (["Hủy hàng", "Hoàn hàng"].includes(currentStatus)) {
            return false;
          }

          if (
            ["Chờ xác nhận", "Đang chuẩn bị hàng", "Đang giao"].includes(
              currentStatus,
            )
          ) {
            return !disallowedTargets.includes(newStatus);
          }

          if (
            currentStatus === "Yêu cầu hoàn" &&
            ["Hoàn hàng", "Hoàn thành"].includes(newStatus)
          ) {
            return true;
          }

          return false;
        }

        if (
          isOwner &&
          currentStatus === "Chờ xác nhận" &&
          newStatus === "Hủy hàng"
        ) {
          return true;
        }

        if (
          isOwner &&
          currentStatus === "Hoàn thành" &&
          newStatus === "Yêu cầu hoàn"
        ) {
          return true;
        }

        if (
          isOwner &&
          currentStatus === "Yêu cầu hoàn" &&
          newStatus === "Hoàn thành"
        ) {
          return true;
        }

        return false;
      };

      if (
        !canUpdateOrderStatus({
          currentStatus,
          newStatus: status,
          isOwner,
        })
      ) {
        const error = new Error(
          "Không thể cập nhật, hãy kiểm tra lại trạng thái",
        );
        error.EC = 403;
        error.EM = "Không thể cập nhật, hãy kiểm tra lại trạng thái";
        throw error;
      }

      const updateFields = {
        order_status: status,
      };

      if (isAdmin && status === "Hoàn thành") {
        updateFields.is_paid = true;
        updateFields.received_date = new Date();
      }

      if (isOwner && status === "Yêu cầu hoàn") {
        updateFields.is_require_refund = true;
      }

      updateOrder = await Order.findOneAndUpdate(
        {
          _id: orderId,
          order_status: currentStatus,
        },
        updateFields,
        {
          new: true,
          runValidators: true,
          session,
        },
      );

      if (!updateOrder) {
        const error = new Error("Trạng thái đơn hàng đã thay đổi");
        error.EC = 3;
        error.EM = "Cập nhật đơn hàng không thành công";
        throw error;
      }

      if (["Hủy hàng", "Hoàn hàng"].includes(status)) {
        await restoreStockForOrderProducts(order.products, session);
      }

      if (
        isAdmin &&
        status === "Hoàn thành" &&
        currentStatus !== "Yêu cầu hoàn"
      ) {
        await adjustProductSoldForOrderProducts(order.products, 1, session);
      }

      if (status === "Hoàn hàng") {
        await adjustProductSoldForOrderProducts(order.products, -1, session);
      }
    });

    const role = options.bypassPermission
      ? "system"
      : isAdmin
        ? "admin"
        : "owner";

    const descMap = {
      admin: {
        "Đang chuẩn bị hàng": "Đơn hàng của bạn đang được chuẩn bị.",
        "Đang giao": "Đơn hàng đang được giao đến bạn.",
        "Hoàn thành":
          currentStatus === "Yêu cầu hoàn"
            ? "Rất tiếc, yêu cầu hoàn hàng của bạn không được chấp nhận."
            : "Đơn hàng đã được giao, cảm ơn bạn đã mua hàng tại WTM Sport!",
        "Hoàn hàng": "Đơn hàng đã được hoàn trả thành công.",
      },
      owner: {
        "Yêu cầu hoàn":
          "Yêu cầu hoàn hàng của bạn đã được tiếp nhận, vui lòng chờ để được liên hệ làm việc.",
        "Hủy hàng": "Đơn hàng của bạn đã được hủy, xin lỗi quý khách.",
      },
      system: {
        "Hủy hàng":
          "Đơn hàng của bạn đã bị hủy do quá thời gian thanh toán, vui lòng đặt lại đơn hàng nếu cần.",
      },
    };

    const imageMap = {
      admin: {
        "Đang chuẩn bị hàng":
          "https://media.istockphoto.com/id/1372074867/vi/vec-to/chu%E1%BA%A9n-b%E1%BB%8B-s%C6%A1-b%E1%BB%99.jpg",
        "Đang giao":
          "https://dungculambanh.com.vn/wp-content/uploads/freight-icon-png-11.png",
        "Hoàn thành":
          currentStatus === "Yêu cầu hoàn"
            ? "https://vietcalib.vn/wp-content/uploads/2023/02/Icon-doi-tra.png"
            : "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTfz3upZJUzgki4bn27faJf6gPIIo7Yo5HxZg&s",
        "Hoàn hàng":
          "https://beewatch.vn/wp-content/uploads/2021/07/Icon-Doi-Tra-Hang.jpg",
      },
      owner: {
        "Yêu cầu hoàn":
          "https://icon-library.com/images/cancelled-icon/cancelled-icon-4.jpg",
        "Hủy hàng":
          "https://png.pngtree.com/png-clipart/20240513/original/pngtree-help-desk-icon-reception-info-professional-photo-png-image_15081159.png",
      },
      system: {
        "Hủy hàng":
          "https://img.freepik.com/premium-vector/payment-canceled-illustration_8499-3034.jpg",
      },
    };

    const notify_desc = descMap[role]?.[status];
    const img = imageMap[role]?.[status];

    if (notify_desc && img) {
      await createNotificationForUser(updateOrder.user_id, {
        notify_type: "Tình trạng đơn hàng",
        notify_title: `Đơn hàng #${updateOrder._id} đã được cập nhật.`,
        notify_desc,
        order_id: updateOrder._id,
        img,
      });
    }

    if (isAdmin && login_history_id) {
      await logActivityHistory({
        login_history_id,
        activity: {
          action: "Cập nhật trạng thái đơn hàng",
          order_id: updateOrder._id,
          prev_status: currentStatus,
          new_status: status,
        },
      });
    }

    return {
      EC: 0,
      EM: "Cập nhật trạng thái đơn hàng thành công",
      data: updateOrder,
    };
  } catch (error) {
    console.error("updateStatus transaction error:", error);

    return {
      EC: error.EC || 500,
      EM: error.EM || "Cập nhật đơn hàng không thành công",
    };
  } finally {
    await session.endSession();
  }
};

const getDetailOrder = async (orderId, user) => {
  const order = await Order.findById(orderId).populate("products.product_id");
  if (!order) {
    return { EC: 1, EM: "Đơn hàng không tồn tại", data: null };
  }
  if (order.user_id) {
    if (!order.user_id === user.userId || !user.role === "admin") {
      return {
        EC: 2,
        EM: "Bạn không có quyền truy cập đơn hàng này",
      };
    }
  }
  return {
    EC: 0,
    EM: "Xem chi tiết đơn hàng thành công",
    data: order,
  };
};

const handleCancelPaymentService = async (
  orderCode,
  currentUserId,
  currentUserRole,
) => {
  if (!orderCode) {
    return { EC: 1, EM: "Mã đơn hàng là bắt buộc" };
  }
  if (!checkPaymentIsCancelService(orderCode)) {
    return { EC: 2, EM: "Thông tìn là bắt buộc" };
  } else {
    const order = await Order.findOne({ order_code: orderCode });
    if (!order) {
      return { EC: 3, EM: "Đơn hàng không tồn tại" };
    }
    if (order.order_payment_method === "Paypal" && order.is_paid === false) {
      const result = await updateStatus(
        order._id,
        "Hủy hàng",
        currentUserId,
        currentUserRole,
      );
      if (result.EC === 0) {
        return { EC: 0, EM: "Hủy đơn hàng thành công", data: result.data };
      } else {
        return { EC: 4, EM: result.EM };
      }
    }
  }
};

const getRevenue = async (year) => {
  const startDate = new Date(`${year}-01-01`);
  const endDate = new Date(`${parseInt(year) + 1}-01-01`);
  const result = await Order.aggregate([
    {
      $match: {
        createdAt: { $gte: startDate, $lt: endDate },
      },
    },
    {
      $facet: {
        byMonth: [
          {
            $group: {
              _id: {
                month: { $month: "$createdAt" },
                status: "$order_status",
                payment: "$is_paid",
              },
              total: { $sum: "$order_total_final" },
            },
          },
        ],
      },
    },
  ]);

  const { byMonth, byCategory } = result[0];
  // Doanh thu theo tháng
  const fullMonthly = Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const filtered = byMonth.filter((b) => b._id.month === month);
    const completedRevenue = filtered
      .filter((f) => f._id.status === "Hoàn thành")
      .reduce((acc, curr) => acc + curr.total, 0);
    const cancelledRevenue = filtered
      .filter((f) => f._id.status === "Hủy hàng")
      .reduce((acc, curr) => acc + curr.total, 0);
    const paidRevenue = filtered
      .filter((f) => f._id.payment === true)
      .reduce((acc, curr) => acc + curr.total, 0);

    return {
      month,
      completedRevenue,
      cancelledRevenue,
      paidRevenue,
    };
  });

  return {
    EC: 0,
    EM: "Lấy thống kê thành công",
    data: {
      revenueByMonth: fullMonthly,
    },
  };
};

const getDashboardOverview = async (year) => {
  const selectedYear = Number(year) || new Date().getFullYear();
  const cacheKey = `dashboard:overview:${selectedYear}`;

  const cachedData = await getCache(cacheKey);

  if (cachedData) {
    return {
      EC: 0,
      EM: "Lấy thống kê dashboard thành công",
      data: {
        ...cachedData,
        cache: "HIT",
      },
    };
  }

  const startDate = new Date(`${selectedYear}-01-01T00:00:00.000+07:00`);
  const endDate = new Date(`${selectedYear + 1}-01-01T00:00:00.000+07:00`);

  const [orderStats, totalUsers] = await Promise.all([
    Order.aggregate([
      {
        $match: {
          createdAt: {
            $gte: startDate,
            $lt: endDate,
          },
        },
      },
      {
        $facet: {
          monthly: [
            {
              $group: {
                _id: {
                  month: {
                    $month: "$createdAt",
                  },
                  status: "$order_status",
                  is_paid: "$is_paid",
                },
                totalRevenue: {
                  $sum: "$order_total_final",
                },
                totalOrders: {
                  $sum: 1,
                },
              },
            },
          ],

          summary: [
            {
              $group: {
                _id: null,

                totalOrders: {
                  $sum: 1,
                },

                totalRevenue: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          {
                            $eq: ["$order_status", "Hoàn thành"],
                          },
                          {
                            $eq: ["$is_paid", true],
                          },
                        ],
                      },
                      "$order_total_final",
                      0,
                    ],
                  },
                },

                paidRevenue: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$is_paid", true],
                      },
                      "$order_total_final",
                      0,
                    ],
                  },
                },

                cancelledRevenue: {
                  $sum: {
                    $cond: [
                      {
                        $eq: ["$order_status", "Hủy hàng"],
                      },
                      "$order_total_final",
                      0,
                    ],
                  },
                },
              },
            },
          ],

          categoryRevenue: [
            {
              $match: {
                order_status: "Hoàn thành",
                is_paid: true,
              },
            },
            {
              $unwind: "$products",
            },
            {
              $group: {
                _id: "$products.category_id",
                revenue: {
                  $sum: "$products.product_price",
                },
                quantity: {
                  $sum: "$products.quantity",
                },
              },
            },
            {
              $sort: {
                revenue: -1,
              },
            },
            {
              $limit: 5,
            },
          ],
        },
      },
    ]),

    User.countDocuments(),
  ]);

  const result = orderStats[0] || {};
  const monthly = result.monthly || [];
  const summary = result.summary?.[0] || {};
  const categoryRevenue = result.categoryRevenue || [];

  const revenueByMonth = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;

    const records = monthly.filter((item) => item._id.month === month);

    const completedRevenue = records
      .filter(
        (item) => item._id.status === "Hoàn thành" && item._id.is_paid === true,
      )
      .reduce((total, item) => total + item.totalRevenue, 0);

    const paidRevenue = records
      .filter((item) => item._id.is_paid === true)
      .reduce((total, item) => total + item.totalRevenue, 0);

    const cancelledRevenue = records
      .filter((item) => item._id.status === "Hủy hàng")
      .reduce((total, item) => total + item.totalRevenue, 0);

    return {
      month,
      completedRevenue,
      paidRevenue,
      cancelledRevenue,
    };
  });

  const dashboardData = {
    year: selectedYear,
    totalUsers,
    totalOrders: summary.totalOrders || 0,
    totalRevenue: summary.totalRevenue || 0,
    paidRevenue: summary.paidRevenue || 0,
    cancelledRevenue: summary.cancelledRevenue || 0,
    revenueByMonth,
    categoryRevenue,
  };

  await setCache(cacheKey, dashboardData, 300);

  return {
    EC: 0,
    EM: "Lấy thống kê dashboard thành công",
    data: {
      ...dashboardData,
      cache: "MISS",
    },
  };
};

module.exports = {
  createOrder,
  getAllOrder,
  getOrderByUser,
  previewOrder,
  updateStatus,
  getDetailOrder,
  handleCancelPaymentService,
  getRevenue,
  getDashboardOverview,
};
