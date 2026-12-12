import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

vi.mock("../services/api", async (orig) => ({
  ...(await orig<any>()),
  api: { get: vi.fn(async (_p: string, params: any) => ({ items: [{ id: 1, name: "Mysuru", district: "Mysuru" }, { id: 2, name: "Mandya", district: "Mandya" }].filter((s) => s.name.toLowerCase().includes((params?.q || "").toLowerCase())) })) },
}));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: null }) }));

import JourneyForm from "../components/JourneyForm";
import StopInput from "../components/StopInput";
import Booking from "../pages/Booking";
import { Login } from "../pages/Auth";
import { DemoNotice } from "../components/ui";
import { errorMessage } from "../services/api";
import { fmtDuration, csvOf } from "../services/format";
import { canonicalPlace, LANGUAGES, LanguageProvider, localizePlace, useLanguage } from "../hooks/useLanguage";

function LanguageSample() {
  const { language, setLanguage, t } = useLanguage();
  return (
    <>
      <p>{t("Home")}</p>
      <p>{t("Stop order and recorded offsets from the dataset.")}</p>
      <p>{t("What it does")}</p>
      <p>{t("Your next journey starts with a conversation.")}</p>
      <p>{t("Submit booking request")}</p>
      <p>{t("Sample 2+3 seat layout with a 7-seat rear row. Seats shown here are not live availability.")}</p>
      <p>{t("Rear row, 7 seats")}</p>
      <p>{t("Alerts & Safety")}</p>
      <p>{t("In an emergency")}</p>
      <p>{t("Sign up")}</p>
      <p>{t("Book KSRTC tickets")}</p>
      <select aria-label="Language test" value={language} onChange={(e) => setLanguage(e.target.value as typeof language)}>
        {LANGUAGES.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
      </select>
    </>
  );
}

test("language selection translates UI labels and persists the selection", async () => {
  localStorage.removeItem("ksrtc_language");
  render(<LanguageProvider><LanguageSample /></LanguageProvider>);
  await userEvent.selectOptions(screen.getByLabelText("Language test"), "kn");
  expect(screen.getByText("ಮುಖಪುಟ")).toBeInTheDocument();
  expect(screen.getByText("ನಿಮ್ಮ ಮುಂದಿನ ಪ್ರಯಾಣವು ಸಂಭಾಷಣೆಯಿಂದ ಆರಂಭವಾಗುತ್ತದೆ.")).toBeInTheDocument();
  expect(screen.getByText("ಡೇಟಾಸೆಟ್‌ನಲ್ಲಿರುವ ನಿಲ್ದಾಣಗಳ ಕ್ರಮ ಮತ್ತು ದಾಖಲಾದ ಸಮಯದ ಅಂತರ.")).toBeInTheDocument();
  expect(screen.getByText("ಇದು ಏನು ಮಾಡುತ್ತದೆ")).toBeInTheDocument();
  expect(screen.getByText("ಬುಕಿಂಗ್ ವಿನಂತಿ ಕಳುಹಿಸಿ")).toBeInTheDocument();
  expect(screen.getByText("ಇದು ಮಾದರಿ 2+3 ಆಸನ ವಿನ್ಯಾಸ ಮತ್ತು ಹಿಂಭಾಗದಲ್ಲಿ 7 ಆಸನಗಳನ್ನು ಹೊಂದಿದೆ. ಇಲ್ಲಿ ತೋರಿಸಿರುವ ಆಸನಗಳು ನೈಜ-ಸಮಯದ ಲಭ್ಯತೆಯನ್ನು ಸೂಚಿಸುವುದಿಲ್ಲ.")).toBeInTheDocument();
  expect(screen.getByText("ಹಿಂಭಾಗದ ಸಾಲು, 7 ಆಸನಗಳು")).toBeInTheDocument();
  expect(screen.getByText("ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಸುರಕ್ಷತೆ")).toBeInTheDocument();
  expect(screen.getByText("ತುರ್ತು ಪರಿಸ್ಥಿತಿಯಲ್ಲಿ")).toBeInTheDocument();
  expect(screen.getByText("ನೋಂದಣಿ")).toBeInTheDocument();
  expect(screen.getByText("KSRTC ಟಿಕೆಟ್ ಬುಕ್ ಮಾಡಿ")).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText("Language test"), "te");
  expect(screen.getByText("వెనుక వరుస, 7 సీట్లు")).toBeInTheDocument();
  expect(screen.getByText("హెచ్చరికలు మరియు భద్రత")).toBeInTheDocument();
  expect(screen.getByText("నమోదు చేసుకోండి")).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText("Language test"), "ta");
  expect(screen.getByText("பின்வரிசை, 7 இருக்கைகள்")).toBeInTheDocument();
  expect(screen.getByText("எச்சரிக்கைகள் மற்றும் பாதுகாப்பு")).toBeInTheDocument();
  expect(screen.getByText("தரவுத்தொகுப்பில் பதிவுசெய்யப்பட்ட நிறுத்த வரிசையும் நேர இடைவெளிகளும்.")).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText("Language test"), "ml");
  expect(screen.getByText("പിന്നിലെ നിര, 7 സീറ്റുകൾ")).toBeInTheDocument();
  expect(screen.getByText("അറിയിപ്പുകളും സുരക്ഷയും")).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText("Language test"), "hi");
  expect(screen.getByText("पीछे की पंक्ति, 7 सीटें")).toBeInTheDocument();
  expect(screen.getByText("अलर्ट और सुरक्षा")).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText("Language test"), "ta");
  await waitFor(() => expect(localStorage.getItem("ksrtc_language")).toBe("ta"));
});

test("booking starts at zero passengers and disables seat selection until set", () => {
  localStorage.removeItem("ksrtc_language");
  render(<MemoryRouter><LanguageProvider><Booking /></LanguageProvider></MemoryRouter>);
  expect(screen.getByLabelText("Number of passengers")).toHaveValue(0);
  expect(screen.getByRole("button", { name: "1A" })).toBeDisabled();
});

test("signup requires name, email, phone number, and password", () => {
  render(<MemoryRouter initialEntries={["/register"]}><LanguageProvider><Login /></LanguageProvider></MemoryRouter>);
  expect(screen.getByLabelText("Name")).toBeRequired();
  expect(screen.getByLabelText("Email")).toBeRequired();
  expect(screen.getByLabelText("Contact phone")).toBeRequired();
  expect(screen.getByLabelText("Password")).toBeRequired();
});

test("place names localize for display and remain canonical for searches", () => {
  expect(localizePlace("Bengaluru", "en")).toBe("Bangalore");
  expect(localizePlace("Bengaluru", "kn")).toBe("ಬೆಂಗಳೂರು");
  expect(canonicalPlace("ಬೆಂಗಳೂರು", "kn")).toBe("Bengaluru");
  expect(canonicalPlace("Bangalore", "en")).toBe("Bengaluru");
});

test("dataset notice stays visible without a demo badge", () => {
  render(<DemoNotice meta={{ is_demo: true }} />);
  expect(screen.queryByText("Demo data")).not.toBeInTheDocument();
  expect(screen.getByText(/Illustrative records, not verified current KSRTC operating information/)).toBeInTheDocument();
});

test("StopInput suggests and selects a stop with the keyboard", async () => {
  const onChange = vi.fn();
  render(<StopInput label="From" value="My" onChange={onChange} />);
  const box = screen.getByRole("combobox", { name: "From" });
  await userEvent.click(box);
  expect(await screen.findByRole("option", { name: /Mysore/ })).toBeInTheDocument();
  await userEvent.keyboard("{ArrowDown}{Enter}");
  expect(onChange).toHaveBeenCalledWith("Mysuru");
});

test("JourneyForm validates required fields and does not submit", async () => {
  const onSubmit = vi.fn();
  render(<JourneyForm onSubmit={onSubmit} />);
  await userEvent.click(screen.getByRole("button", { name: /search buses/i }));
  expect(screen.getByText("Enter where you are starting from.")).toBeInTheDocument();
  expect(screen.getByText("Enter where you are going.")).toBeInTheDocument();
  expect(onSubmit).not.toHaveBeenCalled();
});

test("JourneyForm can replace preferred departure with a route", async () => {
  const onSubmit = vi.fn();
  render(<JourneyForm onSubmit={onSubmit} showRoute submitLabel="Track bus" />);
  expect(screen.getByLabelText("Route")).toBeInTheDocument();
  expect(screen.queryByLabelText("Preferred departure")).not.toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Route"), "Bengaluru-Mysuru Express");
  await userEvent.type(screen.getByRole("combobox", { name: "From" }), "Bengaluru");
  await userEvent.type(screen.getByRole("combobox", { name: "To" }), "Mysuru");
  await userEvent.click(screen.getByRole("button", { name: "Track bus" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ route: "Bengaluru-Mysuru Express" })));
});

test("JourneyForm swap button exchanges source and destination, and rejects identical places", async () => {
  const onSubmit = vi.fn();
  render(<JourneyForm initial={{ source: "Bengaluru", destination: "Mysuru" }} onSubmit={onSubmit} />);
  await userEvent.click(screen.getByRole("button", { name: /swap source and destination/i }));
  expect(screen.getByRole("combobox", { name: "From" })).toHaveValue("Mysore");
  expect(screen.getByRole("combobox", { name: "To" })).toHaveValue("Bangalore");
  await userEvent.click(screen.getByRole("button", { name: /search buses/i }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ source: "Mysuru", destination: "Bengaluru" })));
});

test("JourneyForm blocks same source and destination", async () => {
  const onSubmit = vi.fn();
  render(<JourneyForm initial={{ source: "Mysuru", destination: "mysuru" }} onSubmit={onSubmit} />);
  await userEvent.click(screen.getByRole("button", { name: /search buses/i }));
  expect(screen.getByText("Choose a different destination.")).toBeInTheDocument();
  expect(onSubmit).not.toHaveBeenCalled();
});

test("error messages are normalised for users", () => {
  expect(errorMessage({ detail: "Nope" }, 400).message).toBe("Nope");
  expect(errorMessage({ detail: { message: "Rejected", report: { a: 1 } } }, 422)).toEqual({ message: "Rejected", report: { a: 1 } });
  expect(errorMessage(null, 500).message).toMatch(/server had a problem/);
  expect(errorMessage(null, 429).message).toMatch(/Too many requests/);
});

test("formatting helpers", () => {
  expect(fmtDuration(185)).toBe("3h 05m");
  expect(fmtDuration(45)).toBe("45m");
  expect(csvOf([{ a: "x,y", b: 1 }])).toBe('a,b\n"x,y",1\n');
});
