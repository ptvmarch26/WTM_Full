import { useCallback, useEffect, useRef, useState } from "react";
import SidebarSortComponent from "../../components/SidebarSortComponent/SidebarSortComponent";
import ProductComponent from "../../components/ProductComponent/ProductComponent";
import ButtonComponent from "../../components/ButtonComponent/ButtonComponent";
import PanigationComponent from "../../components/PanigationComponent/PanigationComponent";
import { useProduct } from "../../context/ProductContext";
import { VscSettings } from "react-icons/vsc";
import { FaChevronDown, FaChevronUp } from "react-icons/fa";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { getFavourite } from "../../services/api/FavouriteApi";
import AnimationScroll from "../../components/AnimationScroll/AnimationScroll";

const LIMIT = 12;

const SORT_MAP = {
  "Giá: Cao đến Thấp": "product_price:desc",
  "Giá: Thấp đến Cao": "product_price:asc",
  "Mới nhất": "createdAt:desc",
  "Bán chạy": "product_selled:desc",
};

const cleanParams = (params) => {
  const cleaned = { ...params };

  Object.keys(cleaned).forEach((key) => {
    const value = cleaned[key];

    if (
      value === undefined ||
      value === null ||
      value === "" ||
      (Array.isArray(value) && value.length === 0)
    ) {
      delete cleaned[key];
    }
  });

  return cleaned;
};

const ProductPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const dropdownRef = useRef(null);

  const queryParams = new URLSearchParams(location.search);

  const category = queryParams.get("category") || "";
  const category_gender = queryParams.get("category_gender") || "";
  const category_sub = queryParams.get("category_sub") || "";
  const type = queryParams.get("type") || "";

  const { products, productPagination, fetchProducts } = useProduct();

  const getUrlFilters = useCallback(() => {
    return cleanParams({
      category: category || undefined,
      category_gender: category_gender || undefined,
      category_sub: category_sub || undefined,
    });
  }, [category, category_gender, category_sub]);

  const [selectedFilters, setSelectedFilters] = useState(() => getUrlFilters());

  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [isSortOpen, setSortOpen] = useState(false);

  const [sortText, setSortText] = useState("Lọc theo");
  const [currentSort, setCurrentSort] = useState("");

  const [currentPage, setCurrentPage] = useState(1);

  const { token } = useAuth();
  const [favourites, setFavourites] = useState([]);

  const typeRef = useRef(type);
  const currentSortRef = useRef(currentSort);
  const selectedFiltersRef = useRef(selectedFilters);
  const lastFetchKeyRef = useRef("");

  useEffect(() => {
    typeRef.current = type;
  }, [type]);

  useEffect(() => {
    currentSortRef.current = currentSort;
  }, [currentSort]);

  useEffect(() => {
    selectedFiltersRef.current = selectedFilters;
  }, [selectedFilters]);

  const fetchFavourites = useCallback(async () => {
    if (token) {
      const res = await getFavourite();

      if (res?.result) {
        setFavourites(res.result);
      }
    }
  }, [token]);

  useEffect(() => {
    fetchFavourites();
  }, [fetchFavourites]);

  const triggerFetch = useCallback(
    (filters = {}, sortParam = "", page = 1) => {
      const params = cleanParams({
        ...filters,
        ...(sortParam ? { sort: sortParam } : {}),
        ...(typeRef.current ? { type: typeRef.current } : {}),
        page,
        limit: LIMIT,
      });

      const fetchKey = JSON.stringify(params);

      if (lastFetchKeyRef.current === fetchKey) {
        return;
      }

      lastFetchKeyRef.current = fetchKey;

      console.log("triggerFetch params:", params);

      fetchProducts(params);
    },
    [fetchProducts],
  );

  useEffect(() => {
    const newFilters = getUrlFilters();

    setSelectedFilters(newFilters);
    selectedFiltersRef.current = newFilters;

    setCurrentPage(1);
    typeRef.current = type;

    const sortParam = currentSortRef.current
      ? SORT_MAP[currentSortRef.current]
      : "";

    triggerFetch(newFilters, sortParam, 1);
  }, [getUrlFilters, type, triggerFetch]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setSortOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handlePageChange = useCallback(
    (page) => {
      const nextPage = Number(page);

      if (!nextPage || nextPage === currentPage) {
        return;
      }

      setCurrentPage(nextPage);

      const sortParam = currentSortRef.current
        ? SORT_MAP[currentSortRef.current]
        : "";

      triggerFetch(selectedFiltersRef.current, sortParam, nextPage);

      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    },
    [currentPage, triggerFetch],
  );

  const handleSortChange = useCallback(
    (label) => {
      setCurrentSort(label);
      currentSortRef.current = label;

      setSortText(label);
      setSortOpen(false);
      setCurrentPage(1);

      const sortParam = SORT_MAP[label] || "";

      triggerFetch(selectedFiltersRef.current, sortParam, 1);
    },
    [triggerFetch],
  );

  const handleFilterChange = useCallback(
    (filters) => {
      const nextFilters = cleanParams(filters || {});

      const prevKey = JSON.stringify(selectedFiltersRef.current || {});
      const nextKey = JSON.stringify(nextFilters);

      if (prevKey === nextKey) {
        return;
      }

      setSelectedFilters(nextFilters);
      selectedFiltersRef.current = nextFilters;

      setCurrentPage(1);

      const sortParam = currentSortRef.current
        ? SORT_MAP[currentSortRef.current]
        : "";

      triggerFetch(nextFilters, sortParam, 1);
    },
    [triggerFetch],
  );

  const totalPages = productPagination?.totalPages || 1;

  return (
    <div className="container mx-auto px-2 my-10">
      <div className="relative">
        <div className="border-t-2 border-[rgba(0, 0, 0, 0.1)] w-full my-5"></div>

        <div className="flex flex-wrap gap-4 justify-between">
          <ButtonComponent
            text="Bộ lọc"
            color="white"
            className="text-sm sm:text-base uppercase font-medium flex"
            icon={<VscSettings className="w-5 h-5 ml-2" />}
            onClick={() => setSidebarOpen(true)}
          />

          <div className="relative" ref={dropdownRef}>
            <ButtonComponent
              text={sortText}
              color="white"
              className="text-sm sm:text-base uppercase font-medium"
              icon={
                isSortOpen ? (
                  <FaChevronUp className="w-4 h-4 ml-2" />
                ) : (
                  <FaChevronDown className="w-4 h-4 ml-2" />
                )
              }
              onClick={() => setSortOpen(!isSortOpen)}
            />

            {isSortOpen && (
              <div className="absolute right-0 top-full bg-white shadow-md p-2 rounded w-48 z-10">
                <ul className="space-y-2">
                  <li
                    className="p-2 hover:bg-gray-100 cursor-pointer transition duration-200 rounded"
                    onClick={() => handleSortChange("Giá: Cao đến Thấp")}
                  >
                    Giá: Cao đến Thấp
                  </li>

                  <li
                    className="p-2 hover:bg-gray-100 cursor-pointer transition duration-200 rounded"
                    onClick={() => handleSortChange("Giá: Thấp đến Cao")}
                  >
                    Giá: Thấp đến Cao
                  </li>

                  <li
                    className="p-2 hover:bg-gray-100 cursor-pointer transition duration-200 rounded"
                    onClick={() => handleSortChange("Mới nhất")}
                  >
                    Mới nhất
                  </li>

                  <li
                    className="p-2 hover:bg-gray-100 cursor-pointer transition duration-200 rounded"
                    onClick={() => handleSortChange("Bán chạy")}
                  >
                    Bán chạy
                  </li>
                </ul>
              </div>
            )}
          </div>
        </div>

        <div className="border-t-2 border-[rgba(0, 0, 0, 0.1)] w-full my-5 mb-10"></div>
      </div>

      {products?.length > 0 ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {products.map((product) => (
              <AnimationScroll key={product._id} type="fadeUp" delay={0.1}>
                <ProductComponent
                  item={product}
                  favourites={favourites}
                  onFavouriteChange={fetchFavourites}
                  onClick={() => navigate(`/product/${product._id}`)}
                />
              </AnimationScroll>
            ))}
          </div>

          <div className="flex justify-center mt-10">
            <PanigationComponent
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={handlePageChange}
            />
          </div>
        </>
      ) : (
        <div className="min-h-screen flex items-center justify-center">
          <p className="text-center uppercase text-xl font-semibold text-gray-600">
            Không tìm thấy sản phẩm phù hợp
          </p>
        </div>
      )}

      <SidebarSortComponent
        isOpen={isSidebarOpen}
        onClose={() => {
          setSidebarOpen(false);
        }}
        onFilterChange={handleFilterChange}
      />
    </div>
  );
};

export default ProductPage;
