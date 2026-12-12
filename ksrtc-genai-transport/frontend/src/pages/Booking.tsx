import { FormEvent, useEffect, useState } from "react";
import { CheckCircle2, TicketCheck } from "lucide-react";
import { Link } from "react-router-dom";
import StopInput from "../components/StopInput";
import { ErrorNotice, PageHead } from "../components/ui";
import { useLanguage } from "../hooks/useLanguage";
import { useAuth } from "../hooks/useAuth";
import { ApiError, api } from "../services/api";
import { todayIso } from "../services/format";

type BookingForm = {
  passenger_name: string;
  phone: string;
  source: string;
  destination: string;
  travel_date: string;
  passenger_count: number;
};

const SEAT_ROWS = Array.from({ length: 10 }, (_, index) => ({
  label: String(index + 1),
  left: [`${index + 1}A`, `${index + 1}B`],
  right: [`${index + 1}C`, `${index + 1}D`, `${index + 1}E`],
})).concat([{ label: "11", left: [], right: ["11A", "11B", "11C", "11D", "11E", "11F", "11G"] }]);

export default function Booking() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [booking, setBooking] = useState<BookingForm>({
    passenger_name: "", phone: "", source: "", destination: "", travel_date: todayIso(), passenger_count: 0,
  });
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [request, setRequest] = useState<{ id: number; seats: string[] } | null>(null);

  useEffect(() => {
    if (!user) return;
    setBooking((current) => ({
      ...current,
      passenger_name: current.passenger_name || user.name,
      phone: current.phone || user.phone || "",
    }));
  }, [user]);

  const toggleSeat = (seat: string) => {
    setSelectedSeats((current) => current.includes(seat)
      ? current.filter((value) => value !== seat)
      : current.length < booking.passenger_count ? [...current, seat] : current);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (booking.source.trim().toLocaleLowerCase() === booking.destination.trim().toLocaleLowerCase()) {
      setError(t("Choose a different destination."));
      return;
    }
    if (booking.passenger_count < 1) {
      setError(t("Enter at least one passenger."));
      return;
    }
    if (selectedSeats.length !== booking.passenger_count) {
      setError(t("Select one seat for each passenger."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api.post<{ request_id: number }>("/booking-requests", {
        ...booking,
        selected_seats: selectedSeats,
      });
      setRequest({ id: result.request_id, seats: selectedSeats });
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t("Unable to submit your booking request. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead title="Book KSRTC tickets">
        {t("Send a booking request to the transport team. They can contact you to confirm availability and fare.")}
      </PageHead>
      <section className="wrap section" style={{ paddingTop: 0, paddingBottom: 64 }}>
        <div className="card stack">
          <div className="notice info">
            <TicketCheck size={18} />
            <div><p>{t("Sample 2+3 seat layout with a 7-seat rear row. Seats shown here are not live availability.")}</p>
              <p>{t("Submitting a request does not reserve a seat or issue a ticket. Your contact details are visible to administrators for follow-up.")}</p>
              {user
                ? <p>{t("This request will be saved in your profile history.")}</p>
                : <p>{t("Sign in to save your booking-request history in your profile.")} <Link to="/login">{t("Sign in")}</Link> · <Link to="/register">{t("Sign up")}</Link></p>}</div>
          </div>
          {request ? (
            <div className="notice info" role="status">
              <CheckCircle2 size={18} />
              <div>
                <p><strong>{t("Booking request received")} #{request.id}</strong></p>
                <p>{t("Your request has been recorded. This is not a confirmed booking or ticket; wait for the transport team to contact you.")}</p>
                <p>{t("Requested seats")}: {request.seats.join(", ")}</p>
                <button className="btn btn-ghost btn-sm" onClick={() => setRequest(null)}>{t("Submit another request")}</button>
              </div>
            </div>
          ) : (
            <form className="stack" onSubmit={submit}>
              {error && <ErrorNotice message={t(error)} />}
              <div className="jform-row" style={{ marginTop: 0 }}>
                <div className="field"><label htmlFor="booking-name">{t("Passenger name")}</label>
                  <input id="booking-name" className="input" autoComplete="name" required minLength={2} maxLength={100} value={booking.passenger_name}
                    onChange={(event) => setBooking({ ...booking, passenger_name: event.target.value })} /></div>
                <div className="field"><label htmlFor="booking-phone">{t("Contact phone")}</label>
                  <input id="booking-phone" className="input" type="tel" autoComplete="tel" required minLength={8} maxLength={20} value={booking.phone}
                    onChange={(event) => setBooking({ ...booking, phone: event.target.value })} /></div>
              </div>
              <div className="jform-row" style={{ marginTop: 0 }}>
                <StopInput label={t("From")} value={booking.source} required onChange={(source) => setBooking({ ...booking, source })} placeholder={t("e.g. Bengaluru")} />
                <StopInput label={t("To")} value={booking.destination} required onChange={(destination) => setBooking({ ...booking, destination })} placeholder={t("e.g. Mysuru")} />
              </div>
              <div className="jform-row" style={{ marginTop: 0 }}>
                <div className="field"><label htmlFor="booking-date">{t("Travel date")}</label>
                  <input id="booking-date" className="input" type="date" min={todayIso()} required value={booking.travel_date}
                    onChange={(event) => setBooking({ ...booking, travel_date: event.target.value })} /></div>
                <div className="field"><label htmlFor="booking-passengers">{t("Number of passengers")}</label>
                  <input id="booking-passengers" className="input" type="number" min={0} max={7} required value={booking.passenger_count}
                    onChange={(event) => {
                      const count = Math.max(0, Math.min(7, Number(event.target.value) || 0));
                      setBooking({ ...booking, passenger_count: count });
                      setSelectedSeats((current) => current.slice(0, count));
                    }} /></div>
              </div>
              <fieldset className="seat-picker">
                <legend>{t("Choose your requested seats")} ({selectedSeats.length}/{booking.passenger_count})</legend>
                <p className="hint">{t("Select one sample seat per passenger. The transport team must confirm actual availability.")}</p>
                <div className="seat-map" role="group" aria-label={t("Sample 2+3 seat layout with a 7-seat rear row")}>
                  <span className="seat-front">{t("Front of bus")}</span>
                  {SEAT_ROWS.map((row, index) => (
                    <div className={`seat-row ${index === SEAT_ROWS.length - 1 ? "rear" : ""}`} key={row.label} aria-label={index === SEAT_ROWS.length - 1 ? t("Rear row, 7 seats") : `${t("Row")} ${row.label}`}>
                      {index === SEAT_ROWS.length - 1 ? row.right.map((seat) => (
                        <button key={seat} type="button" disabled={booking.passenger_count === 0} className={`seat ${selectedSeats.includes(seat) ? "selected" : ""}`}
                          aria-pressed={selectedSeats.includes(seat)} onClick={() => toggleSeat(seat)}>{seat}</button>
                      )) : (
                        <>
                          {row.left.map((seat) => (
                            <button key={seat} type="button" disabled={booking.passenger_count === 0} className={`seat ${selectedSeats.includes(seat) ? "selected" : ""}`}
                              aria-pressed={selectedSeats.includes(seat)} onClick={() => toggleSeat(seat)}>{seat}</button>
                          ))}
                          <span className="seat-aisle" aria-hidden="true" />
                          {row.right.map((seat) => (
                            <button key={seat} type="button" disabled={booking.passenger_count === 0} className={`seat ${selectedSeats.includes(seat) ? "selected" : ""}`}
                              aria-pressed={selectedSeats.includes(seat)} onClick={() => toggleSeat(seat)}>{seat}</button>
                          ))}
                        </>
                      )}
                    </div>
                  ))}
                </div>
                <p className="hint">{t("Requested seats")}: {selectedSeats.length ? selectedSeats.join(", ") : t("None selected")}</p>
              </fieldset>
              <button className="btn btn-dark" type="submit" disabled={busy}>
                <TicketCheck size={17} /> {busy ? t("Submitting request…") : t("Submit booking request")}
              </button>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
