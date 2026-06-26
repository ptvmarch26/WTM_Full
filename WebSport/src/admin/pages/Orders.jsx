import { useEffect, useState } from "react";
import { Table, Input, Select, Button } from "antd";
import { ExportOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useOrder } from "../../context/OrderContext";
import moment from "moment";
import { usePopup } from "../../context/PopupContext";

const { Option } = Select;

const statusOrder = [
  "Chờ xác nhận",
  "Đang chuẩn bị hàng",
  "Đang giao",
  "Hoàn thành",
  "Yêu cầu hoàn",
  "Hoàn hàng",
  "Hủy hàng",
];

const Orders = () => {
  const { orders, orderPagination, fetchOrders, handleUpdateOrderStatus } =
    useOrder();

  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const [searchText, setSearchText] = useState("");
  const [filterStatus, setFilterStatus] = useState(null);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(5);

  const navigate = useNavigate();
  const { showPopup } = usePopup();

  useEffect(() => {
    fetchOrders({
      page,
      limit,
      orderStatus: filterStatus || "all",
      // keyword: debouncedSearchText,
      sort: "createdAt:desc",
    });
  }, [page, limit, filterStatus]);

  const handleStatusChange = async (orderId, newStatus) => {
    const result = await handleUpdateOrderStatus(orderId, newStatus);

    if (result.EC === 0) {
      await fetchOrders({
        page,
        limit,
        orderStatus: filterStatus || "all",
        // keyword: debouncedSearchText,
        sort: "createdAt:desc",
      });

      showPopup(result.EM);
    } else {
      showPopup(result.EM, false);
    }
  };

  const columns = [
    {
      title: "Mã đơn",
      dataIndex: "_id",
      key: "_id",
    },
    {
      title: "Sản phẩm",
      dataIndex: "products",
      key: "products",
      render: (products) => <span>{`${products.length} sản phẩm`}</span>,
    },
    {
      title: "Ngày đặt",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (date) => moment(date).format("YYYY-MM-DD HH:mm"),
    },
    {
      title: "Khách hàng",
      dataIndex: "user_id",
      key: "user_id",
    },
    {
      title: "Hình thức",
      dataIndex: "order_payment_method",
      key: "order_payment_method",
      render: (value) => value?.toUpperCase(),
    },
    {
      title: "Tổng tiền",
      dataIndex: "order_total_final",
      key: "order_total_final",
      render: (value) => `${value?.toLocaleString()}đ`,
    },
    {
      title: "Trạng thái",
      dataIndex: "order_status",
      key: "order_status",
      render: (status, record) => (
        <Select
          value={status}
          onChange={(newStatus) => {
            handleStatusChange(record._id, newStatus);
          }}
          className="min-w-[200px]"
          onClick={(e) => e.stopPropagation()}
        >
          {statusOrder.map((s) => (
            <Option key={s} value={s}>
              {s}
            </Option>
          ))}
        </Select>
      ),
      onCell: () => ({
        onClick: (e) => {
          e.stopPropagation();
        },
      }),
    },
  ];

  return (
    <div className="lg:ml-[300px] mt-[64px] px-2 py-4 lg:p-6 min-h-screen">
      <div className="space-y-3 mb-4">
        <div className="flex gap-4">
          <Input
            placeholder="Tìm kiếm theo mã đơn hàng..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="rounded-none"
          />

          <Button
            type="primary"
            icon={<ExportOutlined />}
            className="rounded-none"
          >
            Xuất file
          </Button>
        </div>

        <div className="flex justify-between">
          <Select
            placeholder="Trạng thái đơn hàng"
            value={filterStatus}
            onChange={(value) => {
              setFilterStatus(value);
              setPage(1);
            }}
            allowClear
            className="w-[300px]"
          >
            {statusOrder.map((status, index) => (
              <Option key={index} value={status}>
                {status}
              </Option>
            ))}
          </Select>
        </div>
      </div>

      <div className="bg-white p-4 shadow-lg">
        <Table
          rowSelection={{
            selectedRowKeys,
            onChange: setSelectedRowKeys,
          }}
          dataSource={orders}
          columns={columns}
          pagination={{
            current: orderPagination?.page || page,
            pageSize: orderPagination?.limit || limit,
            total: orderPagination?.totalItems || 0,
            showSizeChanger: true,
            pageSizeOptions: ["5", "10", "20", "50"],
            onChange: (nextPage, nextPageSize) => {
              if (nextPageSize !== limit) {
                setLimit(nextPageSize);
                setPage(1);
              } else {
                setPage(nextPage);
              }
            },
          }}
          rowKey="_id"
          onRow={(record) => ({
            onClick: () => navigate(`/admin/order-details/${record._id}`),
          })}
          scroll={{ x: "max-content" }}
          className="cursor-pointer"
        />
      </div>
    </div>
  );
};

export default Orders;
