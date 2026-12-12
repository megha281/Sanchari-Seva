import { useState } from "react";
import { api } from "../../services/api";
import { useAsync } from "../../hooks/useAsync";
import { EmptyState, ErrorNotice, Pager, SkeletonList } from "../../components/ui";
import { fmtStamp } from "../../services/format";

export default function BookingRequests() {
  const [page, setPage] = useState(1);
  const requests = useAsync(() => api.get("/admin/booking-requests", { page, page_size: 20 }), [page]);
  return (
    <div className="stack">
      <div>
        <h1 style={{ fontSize: "2.2rem", marginBottom: 4 }}>Booking requests</h1>
        <p className="muted" style={{ margin: 0 }}>Passenger requests for follow-up. These are not confirmed bookings.</p>
      </div>
      {requests.loading && <SkeletonList n={4} h={52} />}
      {requests.error && <ErrorNotice message={requests.error} />}
      {requests.data && (requests.data.items.length === 0 ? <EmptyState title="No booking requests yet">New passenger requests will appear here.</EmptyState> : (
        <div className="table-wrap">
          <table className="t stackable">
            <thead><tr><th>Request</th><th>Passenger</th><th>Contact</th><th>Journey</th><th>Date</th><th>Passengers</th><th>Requested seats</th><th>Received</th><th>Status</th></tr></thead>
            <tbody>{requests.data.items.map((request: any) => (
              <tr key={request.id}>
                <td data-label="Request" className="tnum">#{request.id}</td>
                <td data-label="Passenger">{request.passenger_name}</td>
                <td data-label="Contact"><a href={`tel:${request.phone}`}>{request.phone}</a></td>
                <td data-label="Journey">{request.source} → {request.destination}</td>
                <td data-label="Date">{request.travel_date}</td>
                <td data-label="Passengers" className="tnum">{request.passenger_count}</td>
                <td data-label="Requested seats">{request.selected_seats?.join(", ")}</td>
                <td data-label="Received">{fmtStamp(request.created_at)}</td>
                <td data-label="Status"><span className="badge badge-demo">{request.status}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
      {requests.data && <Pager page={page} pageSize={20} total={requests.data.total} onPage={setPage} />}
    </div>
  );
}
