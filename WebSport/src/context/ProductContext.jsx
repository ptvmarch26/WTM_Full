import { createContext, useCallback, useContext, useState } from "react";
import {
  getAllProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getDetailsProduct,
} from "../services/api/ProductApi";

const ProductContext = createContext();

const defaultProductPagination = {
  page: 1,
  limit: 12,
  totalItems: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false,
};

export const ProductProvider = ({ children }) => {
  const [products, setProducts] = useState([]);
  const [productDetails, setProductDetails] = useState(null);
  const [productPagination, setProductPagination] = useState(
    defaultProductPagination
  );

  const fetchProducts = useCallback(async (params = {}) => {
    try {
      const res = await getAllProducts(params);

      if (res?.EC === 0) {
        setProducts(res.result?.products || []);
        setProductPagination(
          res.result?.pagination || defaultProductPagination
        );
      }

      return res;
    } catch (error) {
      console.error("fetchProducts error:", error);
      return null;
    }
  }, []);

  const fetchProductDetails = async (productId) => {
    const res = await getDetailsProduct(productId);

    if (res?.EC === 0) {
      setProductDetails(res.result);
    }

    return res?.result;
  };

  const addProduct = async (productData) => {
    const res = await createProduct(productData);
    return res;
  };

  const editProduct = async (productId, updatedData) => {
    const res = await updateProduct(productId, updatedData);
    return res;
  };

  const removeProduct = async (productId) => {
    const res = await deleteProduct(productId);

    if (res?.EC === 0) {
      setProducts((prev) => prev.filter((p) => p._id !== productId));
    }

    return res;
  };

  return (
    <ProductContext.Provider
      value={{
        products,
        productPagination,
        pagination: productPagination,
        productDetails,
        setProducts,
        setProductDetails,
        fetchProducts,
        fetchProductDetails,
        addProduct,
        editProduct,
        removeProduct,
      }}
    >
      {children}
    </ProductContext.Provider>
  );
};

export const useProduct = () => {
  return useContext(ProductContext);
};