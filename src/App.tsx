import { BrowserRouter, Route, Routes } from "react-router-dom";

import { AppShell } from "@/components/layout/AppShell";
import { AuthGate } from "@/components/AuthGate";
import { Account } from "@/pages/Account";
import { Analysis } from "@/pages/Analysis";
import { Calendar } from "@/pages/Calendar";
import { Dashboard } from "@/pages/Dashboard";
import { Health } from "@/pages/Health";
import { Learning } from "@/pages/Learning";
import { Nutrition } from "@/pages/Nutrition";
import { Reading } from "@/pages/Reading";
import { Reflections } from "@/pages/Reflections";
import { QuickLog } from "@/pages/QuickLog";
import { Reminders } from "@/pages/Reminders";

function App() {
  return (
    <AuthGate>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<Dashboard />} />
            <Route path="learning" element={<Learning />} />
            <Route path="reading" element={<Reading />} />
            <Route path="nutrition" element={<Nutrition />} />
            <Route path="health" element={<Health />} />
            <Route path="reflections" element={<Reflections />} />
            <Route path="analysis" element={<Analysis />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="reminders" element={<Reminders />} />
            <Route path="quick-log" element={<QuickLog />} />
            <Route path="account" element={<Account />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthGate>
  );
}

export default App;
