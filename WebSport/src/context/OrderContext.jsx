import { createContext, useContext, useState } from "react";
import {
  getAllOrders,
  getOrderByUser,
  getOrderDetail,
  createOrder,
  updateOrderStatus,
} from "../services/api/OrderApi";

const OrderContext = createContext();

const defaultPagination = {
  page: 1,
  limit: 10,
  totalItems: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false,
};

export const OrderProvider = ({ children }) => {
  const [orders, setOrders] = useState([]);
  const [orderDetails, setOrderDetails] = useState(null);
  const [orderPagination, setOrderPagination] = useState(defaultPagination);

  const fetchOrders = async (params = {}) => {
    const res = await getAllOrders(params);

    if (res?.EC === 0) {
      setOrders(res.result?.orders || []);
      setOrderPagination(res.result?.pagination || defaultPagination);
      return res.result;
    }

    return res;
  };

  const fetchOrdersByUser = async (params = {}) => {
    const res = await getOrderByUser(params);

    if (res?.EC === 0) {
      setOrders(res.result?.orders || []);
      setOrderPagination(res.result?.pagination || defaultPagination);
    }

    return res;
  };

  const fetchOrderDetail = async (orderId) => {
    const res = await getOrderDetail(orderId);
    if (res) setOrderDetails(res?.result);
    return res.result;
  };

  const handleCreateOrder = async (orderData) => {
    const res = await createOrder(orderData);
    return res;
  };

  const handleUpdateOrderStatus = async (orderId, status) => {
    return await updateOrderStatus(orderId, status);
  };

  return (
    <OrderContext.Provider
      value={{
        orders,
        setOrders,
        orderPagination,
        setOrderPagination,
        orderDetails,
        fetchOrders,
        fetchOrdersByUser,
        fetchOrderDetail,
        handleCreateOrder,
        handleUpdateOrderStatus,
      }}
    >
      {children}
    </OrderContext.Provider>
  );
};

export const useOrder = () => useContext(OrderContext);