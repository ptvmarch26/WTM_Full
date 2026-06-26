import { LiaUsersSolid } from "react-icons/lia";
import { IoCartSharp } from "react-icons/io5";
import { RiMoneyDollarCircleFill } from "react-icons/ri";
import Chart from "react-apexcharts";
import { useEffect, useState } from "react";
import { useUser } from "../../context/UserContext";
import { getDashboardOverview } from "../../services/api/OrderApi";
import { Select } from "antd";

const defaultRevenueByMonth = Array.from({ length: 12 }, (_, index) => ({
  month: index + 1,
  completedRevenue: 0,
  paidRevenue: 0,
  cancelledRevenue: 0,
}));

const defaultDashboardData = {
  totalUsers: 0,
  totalOrders: 0,
  totalRevenue: 0,
  paidRevenue: 0,
  cancelledRevenue: 0,
  revenueByMonth: defaultRevenueByMonth,
  categoryRevenue: [],
};

function Dashboard() {
  const { fetchUser } = useUser();

  const [dashboardData, setDashboardData] = useState(defaultDashboardData);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

  const { Option } = Select;

  const years = Array.from(
    { length: 6 },
    (_, i) => new Date().getFullYear() - 5 + i,
  );

  const fetchDashboardData = async (year) => {
    try {
      const response = await getDashboardOverview(year);

      console.log("Dashboard overview response:", response);
      if (response?.EC === 0) {
        setDashboardData({
          ...defaultDashboardData,
          ...response.result,
          revenueByMonth:
            response.result?.revenueByMonth || defaultRevenueByMonth,
          categoryRevenue: response.result?.categoryRevenue || [],
        });
      }
    } catch (error) {
      console.error("Fetch dashboard data error:", error);
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      const user = await fetchUser();

      if (user?.result?.role !== "admin") {
        window.location.href = "/sign-in";
        return;
      }

      fetchDashboardData(selectedYear);
    };

    fetchData();
  }, []);

  const handleYearChange = (year) => {
    setSelectedYear(year);
    fetchDashboardData(year);
  };

  const lineOptions = {
    chart: {
      type: "area",
    },
    xaxis: {
      categories: [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
      ],
    },
    colors: ["#1E90FF"],
    fill: {
      type: "gradient",
    },
    dataLabels: {
      enabled: false,
    },
    tooltip: {
      enabled: true,
    },
  };

  const lineSeries = [
    {
      name: "Doanh thu hàng tháng",
      data: dashboardData.revenueByMonth.map(
        (item) => item.completedRevenue || 0,
      ),
    },
  ];

  const barOptions = {
    chart: {
      type: "bar",
    },
    xaxis: {
      categories: [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
      ],
    },
    colors: ["#1E90FF", "#2ECC71"],
    plotOptions: {
      bar: {
        horizontal: false,
        columnWidth: "60%",
      },
    },
    dataLabels: {
      enabled: false,
    },
    tooltip: {
      enabled: true,
    },
  };

  const barSeries = [
    {
      name: "Đã thanh toán",
      data: dashboardData.revenueByMonth.map((item) => item.paidRevenue || 0),
    },
    {
      name: "Đã hủy hàng",
      data: dashboardData.revenueByMonth.map(
        (item) => item.cancelledRevenue || 0,
      ),
    },
  ];

  const hasCategoryData =
    dashboardData.categoryRevenue?.length > 0 &&
    dashboardData.categoryRevenue.some((item) => Number(item.revenue) > 0);

  const donutLabels = hasCategoryData
    ? dashboardData.categoryRevenue.map(
        (item) =>
          item.category_name ||
          item.categoryName ||
          item.name ||
          item._id ||
          "Khác",
      )
    : ["Chưa có dữ liệu"];

  const donutSeries = hasCategoryData
    ? dashboardData.categoryRevenue.map((item) => Number(item.revenue || 0))
    : [1];

  const donutOptions = {
    labels: donutLabels,
    colors: ["#20c997", "#007bff", "#dc3545", "#f39c12", "#8e44ad"],
    legend: {
      position: "bottom",
    },
    dataLabels: {
      enabled: false,
    },
    tooltip: {
      enabled: true,
      y: {
        formatter: (value) => {
          if (!hasCategoryData) return "0đ";
          return `${Number(value || 0).toLocaleString()}đ`;
        },
      },
    },
  };

  return (
    <div className="lg:ml-[300px] mt-[64px] px-2 py-4 lg:p-6 min-h-screen">
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6 mt-4">
        <div className="bg-white flex gap-5 py-6 px-2 rounded-lg shadow-lg">
          <div className="bg-blue-500 w-20 h-20 rounded-md flex items-center justify-center">
            <LiaUsersSolid className="text-white text-[40px]" />
          </div>

          <div className="flex flex-col justify-between">
            <p className="text-xl font-medium">Khách hàng</p>
            <p className="text-[26px] font-bold">{dashboardData.totalUsers}</p>
          </div>
        </div>

        <div className="bg-white flex gap-5 py-6 px-2 rounded-lg shadow-lg">
          <div className="bg-yellow-500 w-20 h-20 rounded-md flex items-center justify-center">
            <IoCartSharp className="text-white text-[40px]" />
          </div>

          <div className="flex flex-col justify-between">
            <p className="text-xl font-medium">Đơn hàng</p>
            <p className="text-[26px] font-bold">{dashboardData.totalOrders}</p>
          </div>
        </div>

        <div className="bg-white flex gap-5 py-6 px-2 rounded-lg shadow-lg lg:col-span-2 xl:col-span-1">
          <div className="bg-green-500 w-20 h-20 rounded-md flex items-center justify-center">
            <RiMoneyDollarCircleFill className="text-white text-[40px]" />
          </div>

          <div className="flex flex-col justify-between">
            <p className="text-xl font-medium">Doanh thu</p>
            <p className="text-[26px] font-bold">
              {Number(dashboardData.totalRevenue || 0).toLocaleString()}đ
            </p>
          </div>
        </div>
      </div>

      <div className="mt-8 flex justify-end mb-4">
        <div className="flex items-center gap-2">
          <label htmlFor="yearFilter" className="font-medium">
            Năm:
          </label>

          <Select
            id="yearFilter"
            value={selectedYear}
            onChange={handleYearChange}
            className="min-w-[100px]"
            style={{ width: 120 }}
          >
            {years.map((year) => (
              <Option key={year} value={year}>
                {year}
              </Option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6 mt-8">
        <div className="bg-white p-4 rounded-lg shadow-lg col-span-2">
          <h3 className="text-lg font-semibold mb-4 text-center uppercase">
            Doanh thu năm
          </h3>

          <Chart
            options={lineOptions}
            series={lineSeries}
            type="area"
            height={250}
          />
        </div>

        <div className="bg-white p-4 rounded-lg shadow-lg col-span-2 md:col-span-1">
          <h3 className="text-lg font-semibold mb-4 text-center uppercase">
            Doanh Thu Theo Trạng Thái Đơn Hàng
          </h3>

          <Chart
            options={barOptions}
            series={barSeries}
            type="bar"
            height={250}
          />
        </div>

        <div className="bg-white p-4 rounded-lg shadow-lg col-span-2 md:col-span-1">
          <h3 className="text-lg font-semibold mb-4 text-center uppercase">
            Doanh thu theo danh mục sản phẩm
          </h3>

          <Chart
            options={donutOptions}
            series={donutSeries}
            type="donut"
            height={250}
          />
        </div>
      </div>
    </div>
  );
}

export default Dashboard;
