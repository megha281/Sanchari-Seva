import ResourceAdmin from "./ResourceAdmin";
import { fmtInr } from "../../services/format";

const demo = (r: any) => (r.is_demo ? "Yes" : "No");

export const StopsAdmin = () => (
  <ResourceAdmin title="Stops" noun="Stop" intro="Bus stops and locations. Coordinates must be real; leave blank if unknown." listPath="/stops" writePath="/admin/stops" nameOf={(r) => r.name}
    fields={[{ key: "name", label: "Name", type: "text", required: true }, { key: "code", label: "Code", type: "text" }, { key: "district", label: "District", type: "text" },
      { key: "latitude", label: "Latitude", type: "number", step: "any", help: "-90 to 90. Provide both coordinates or neither." }, { key: "longitude", label: "Longitude", type: "number", step: "any" },
      { key: "is_demo", label: "Demonstration record", type: "bool" }]}
    columns={[{ key: "name", label: "Stop" }, { key: "district", label: "District" }, { key: "latitude", label: "Latitude" }, { key: "longitude", label: "Longitude" }, { key: "is_demo", label: "Demo", render: demo }]} />
);

export const ServicesAdmin = () => (
  <ResourceAdmin title="Services" noun="Service" intro="Bus services operating on a route. Deleting a service removes its schedules and fare." listPath="/services" writePath="/admin/services" nameOf={(r) => r.service_no}
    fields={[{ key: "service_no", label: "Service number", type: "text", required: true }, { key: "name", label: "Name", type: "text", required: true },
      { key: "route_id", label: "Route", type: "select", required: true, optionsPath: "/routes", optionLabel: (o) => `${o.code}: ${o.source} to ${o.destination}` },
      { key: "service_type", label: "Service type", type: "text", required: true, help: "e.g. Ordinary, Express, Rajahamsa, Airavat" },
      { key: "is_active", label: "Active (visible to passengers)", type: "bool", default: true }, { key: "is_demo", label: "Demonstration record", type: "bool" }]}
    columns={[{ key: "service_no", label: "Service" }, { key: "name", label: "Name" }, { key: "service_type", label: "Type" }, { key: "route_code", label: "Route" }, { key: "is_active", label: "Active", render: (r) => (r.is_active ? "Yes" : "Hidden") }, { key: "is_demo", label: "Demo", render: demo }]} />
);

export const SchedulesAdmin = () => (
  <ResourceAdmin title="Schedules" noun="Schedule" intro="Departure from the route's first stop and arrival at its last stop." listPath="/schedules" writePath="/admin/schedules" nameOf={(r) => `${r.service_no} ${r.departure_time}`}
    fields={[{ key: "service_id", label: "Service", type: "select", required: true, optionsPath: "/services", optionLabel: (o) => `${o.service_no}: ${o.source} to ${o.destination}` },
      { key: "departure_time", label: "Departure (24h)", type: "time", required: true }, { key: "arrival_time", label: "Arrival (24h)", type: "time", required: true, help: "Earlier than departure means the next day." },
      { key: "operating_days", label: "Operating days", type: "text", default: "Daily", help: "Daily, or e.g. Mon,Tue,Wed" }]}
    columns={[{ key: "service_no", label: "Service" }, { key: "source", label: "From" }, { key: "destination", label: "To" }, { key: "departure_time", label: "Departs" }, { key: "arrival_time", label: "Arrives" }, { key: "operating_days", label: "Runs" }]} />
);

export const FaresAdmin = () => (
  <ResourceAdmin title="Fares" noun="Fare" intro="Full-route fares in rupees. Fares are optional; services without one show 'not recorded'." listPath="/fares" writePath="/admin/fares" nameOf={(r) => r.service_no}
    fields={[{ key: "service_id", label: "Service", type: "select", required: true, optionsPath: "/services", optionLabel: (o) => `${o.service_no}: ${o.source} to ${o.destination}` },
      { key: "amount_inr", label: "Amount (₹)", type: "number", required: true, step: "0.01" }, { key: "is_demo", label: "Demonstration record", type: "bool" }]}
    columns={[{ key: "service_no", label: "Service" }, { key: "source", label: "From" }, { key: "destination", label: "To" }, { key: "amount_inr", label: "Fare", render: (r) => fmtInr(r.amount_inr) }, { key: "is_demo", label: "Demo", render: demo }]} />
);
