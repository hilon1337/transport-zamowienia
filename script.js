
// ==========================================
// KONFIGURACJA SUPABASE
// ==========================================

const SUPABASE_URL = "https://vltbyfjeeynpccbnncdv.supabase.co";
const SUPABASE_KEY = "sb_publishable_icMgyMpsqQjSR06PtvMXIA_vtTK6m2p";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const ADMIN_UID = "0eb59e5b-8cc1-4721-b9a1-d41c21b029ff";
const VIEWER_UID = "2ed71cd4-fee9-43fe-a29b-1b3480c10cf5";

const ONLINE_LIMIT_MS = 2 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 30 * 1000;

// ==========================================
// ZMIENNE
// ==========================================

let aktualnyUzytkownik = null;
let czyAdministrator = false;
let czyOdwiedzajacy = false;
let zamowienia = [];

let heartbeatTimer = null;
let activityTimer = null;

const $ = id => document.getElementById(id);

// ==========================================
// FUNKCJE POMOCNICZE
// ==========================================

function kwota(value) {
  return Number(value || 0).toLocaleString("pl-PL", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }) + " zł";
}

function bezpiecznyTekst(value) {
  return String(value ?? "").replace(/[&<>"']/g, znak => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[znak]);
}

function dzisiaj() {
  const data = new Date();

  const lokalnaData = new Date(
    data.getTime() - data.getTimezoneOffset() * 60000
  );

  return lokalnaData.toISOString().slice(0, 10);
}

function adresUlica(z) {
  return z.ulica || z.adres || "";
}

function adresMiasto(z) {
  return z.miasto || "";
}

function formatujDate(data) {
  if (!data) return "-";

  const wartosc = new Date(data + "T00:00:00");

  if (Number.isNaN(wartosc.getTime())) return "-";

  return wartosc.toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });
}

function formatujGodzine(data) {
  if (!data) return "-";

  return new Date(data).toLocaleTimeString("pl-PL", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function formatujDateIGodzine(data) {
  if (!data) return "-";

  return new Date(data).toLocaleString("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function nazwaUzytkownika(user) {
  if (!user) return "Użytkownik";

  return (
    user.user_metadata?.display_name ||
    user.email ||
    "Użytkownik"
  );
}

function czyAnonimowy(user) {
  return Boolean(
    user?.is_anonymous === true ||
    user?.app_metadata?.provider === "anonymous" ||
    user?.app_metadata?.providers?.includes("anonymous")
  );
}

// ==========================================
// OSOBY WYKONUJĄCE WNIESIENIE
// ==========================================

function pobierzOsobyZFormularza() {
  return [1, 2, 3, 4, 5, 6]
    .map(i => $("osoba" + i).value.trim())
    .filter(Boolean);
}

function ustawOsobyWFormularzu(osoby) {
  const lista = Array.isArray(osoby) ? osoby : [];

  [1, 2, 3, 4, 5, 6].forEach(i => {
    $("osoba" + i).value = lista[i - 1] || "";
  });
}

// ==========================================
// ROLE I EKRANY
// ==========================================

function ustawRole(user) {
  if (!user) return false;

  aktualnyUzytkownik = user;

  czyAdministrator = user.id === ADMIN_UID;
  czyOdwiedzajacy = czyAnonimowy(user);

  const stareKontoViewer = user.id === VIEWER_UID;

  if (
    !czyAdministrator &&
    !czyOdwiedzajacy &&
    !stareKontoViewer
  ) {
    alert("To konto nie ma przydzielonego dostępu do aplikacji.");

    db.auth.signOut();

    aktualnyUzytkownik = null;
    czyAdministrator = false;
    czyOdwiedzajacy = false;

    pokazEkranLogowania();

    return false;
  }

  const nazwa = nazwaUzytkownika(user);

  $("loggedUser").textContent = nazwa;
  $("userInitial").textContent =
    nazwa.charAt(0).toUpperCase();

  $("userRole").textContent = czyAdministrator
    ? "Administrator"
    : "Tryb podglądu";

  document.querySelectorAll(".admin-only").forEach(element => {
    element.classList.toggle("hidden", !czyAdministrator);
  });

  if (!czyAdministrator) {
    $("adminFormPanel").classList.add("hidden");
    $("page-activity").classList.remove("active");
  }

  return true;
}

function pokazEkranAplikacji() {
  $("loginScreen").classList.add("hidden");
  $("appScreen").classList.remove("hidden");
}

function pokazEkranLogowania() {
  $("appScreen").classList.add("hidden");
  $("loginScreen").classList.remove("hidden");
}

function komunikat(elementId, tekst, sukces = false) {
  const element = $(elementId);

  if (!element) return;

  element.textContent = tekst;
  element.style.color = sukces ? "#86efac" : "#fca5a5";
}

// ==========================================
// HISTORIA LOGOWAŃ
// ==========================================

async function zapiszLogowanie(user) {
  const nazwa = nazwaUzytkownika(user);

  const { error } = await db
    .from("login_history")
    .insert([{
      user_id: user.id,
      email: nazwa
    }]);

  if (error) {
    console.error(
      "Nie udało się zapisać logowania:",
      error.message
    );
  }
}

// ==========================================
// AKTYWNOŚĆ UŻYTKOWNIKÓW
// ==========================================

async function zapiszAktywnosc() {
  if (!aktualnyUzytkownik) return;

  const { error } = await db
    .from("user_presence")
    .upsert({
      user_id: aktualnyUzytkownik.id,
      email: nazwaUzytkownika(aktualnyUzytkownik),
      last_seen: new Date().toISOString()
    }, {
      onConflict: "user_id"
    });

  if (error) {
    console.error(
      "Nie udało się zapisać aktywności:",
      error.message
    );
  }
}

function uruchomMonitorowanie() {
  zatrzymajMonitorowanie();

  zapiszAktywnosc();

  heartbeatTimer = setInterval(
    zapiszAktywnosc,
    HEARTBEAT_INTERVAL_MS
  );

  if (czyAdministrator) {
    odswiezAktywnoscAdministratora();

    activityTimer = setInterval(() => {
      if (czyAdministrator) {
        odswiezAktywnoscAdministratora();
      }
    }, HEARTBEAT_INTERVAL_MS);
  }
}

function zatrzymajMonitorowanie() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
  }

  if (activityTimer) {
    clearInterval(activityTimer);
  }

  heartbeatTimer = null;
  activityTimer = null;
}

async function odswiezAktywnoscAdministratora() {
  if (!czyAdministrator) return;

  await Promise.all([
    pobierzStatusyUzytkownikow(),
    pobierzHistorieLogowan()
  ]);

  $("activityUpdated").textContent =
    "Odświeżono: " +
    new Date().toLocaleTimeString("pl-PL");
}

async function pobierzStatusyUzytkownikow() {
  if (!czyAdministrator) return;

  const { data, error } = await db
    .from("user_presence")
    .select("*")
    .order("last_seen", { ascending: false });

  if (error) {
    console.error(
      "Błąd pobierania aktywności:",
      error.message
    );

    $("presenceTable").innerHTML =
      '<tr><td colspan="3">Nie udało się pobrać aktywności.</td></tr>';

    return;
  }

  const lista = data || [];
  const teraz = Date.now();

  const online = lista.filter(user =>
    teraz - new Date(user.last_seen).getTime() <= ONLINE_LIMIT_MS
  );

  $("onlineCount").textContent = online.length;

  if (!lista.length) {
    $("presenceTable").innerHTML =
      '<tr><td colspan="3">Brak zarejestrowanej aktywności.</td></tr>';

    return;
  }

  $("presenceTable").innerHTML = lista.map(user => {
    const jestOnline =
      teraz - new Date(user.last_seen).getTime() <= ONLINE_LIMIT_MS;

    const status = jestOnline
      ? '<span class="status-badge online"><span class="status-dot"></span>Online</span>'
      : '<span class="status-badge offline"><span class="status-dot"></span>Offline</span>';

    return `
      <tr>
        <td>${bezpiecznyTekst(user.email || user.user_id)}</td>
        <td>${status}</td>
        <td>${bezpiecznyTekst(formatujDateIGodzine(user.last_seen))}</td>
      </tr>
    `;
  }).join("");
}

async function pobierzHistorieLogowan() {
  if (!czyAdministrator) return;

  const { data, error } = await db
    .from("login_history")
    .select("*")
    .order("logged_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error(
      "Błąd pobierania historii:",
      error.message
    );

    $("loginHistory").innerHTML =
      '<tr><td colspan="3">Nie udało się pobrać historii.</td></tr>';

    return;
  }

  const lista = data || [];

  const { count, error: countError } = await db
    .from("login_history")
    .select("*", {
      count: "exact",
      head: true
    });

  if (!countError) {
    $("loginCount").textContent = count || 0;
  }

  if (!lista.length) {
    $("loginHistory").innerHTML =
      '<tr><td colspan="3">Nie ma jeszcze żadnych logowań.</td></tr>';

    return;
  }

  $("loginHistory").innerHTML = lista.map(log => `
    <tr>
      <td>${bezpiecznyTekst(log.email || log.user_id)}</td>
      <td>${bezpiecznyTekst(formatujDate(log.logged_at))}</td>
      <td>${bezpiecznyTekst(formatujGodzine(log.logged_at))}</td>
    </tr>
  `).join("");
}

// ==========================================
// WEJŚCIE ODWIEDZAJĄCEGO BEZ HASŁA
// ==========================================

async function wejdzJakoOdwiedzajacy(event) {
  event.preventDefault();

  const nazwa = $("visitorName").value.trim();

  if (!nazwa) {
    komunikat(
      "visitorMessage",
      "Wpisz swoją nazwę lub e-mail."
    );

    return;
  }

  const przycisk = $("visitorButton");

  przycisk.disabled = true;
  przycisk.textContent = "Łączenie...";

  komunikat(
    "visitorMessage",
    "Przygotowywanie dostępu..."
  );

  const { data, error } = await db.auth.signInAnonymously({
    options: {
      data: {
        display_name: nazwa
      }
    }
  });

  przycisk.disabled = false;
  przycisk.textContent = "Wejdź do panelu";

  if (error) {
    komunikat(
      "visitorMessage",
      "Nie udało się wejść: " + error.message
    );

    return;
  }

  if (!data.user || !czyAnonimowy(data.user)) {
    komunikat(
      "visitorMessage",
      "Nie udało się utworzyć konta podglądowego."
    );

    return;
  }

  if (!ustawRole(data.user)) return;

  pokazEkranAplikacji();

  await zapiszLogowanie(data.user);

  uruchomMonitorowanie();

  await pobierzZamowienia();
}

// ==========================================
// LOGOWANIE ADMINISTRATORA
// ==========================================

async function zaloguj(event) {
  event.preventDefault();

  const loginButton = $("loginButton");

  loginButton.disabled = true;
  loginButton.textContent = "Logowanie...";

  komunikat(
    "loginMessage",
    "Sprawdzanie danych..."
  );

  const email = $("email").value.trim();
  const password = $("password").value;

  const { data, error } = await db.auth.signInWithPassword({
    email,
    password
  });

  loginButton.disabled = false;
  loginButton.textContent = "Zaloguj się";

  if (error) {
    komunikat(
      "loginMessage",
      "Błąd logowania: " + error.message
    );

    return;
  }

  if (!ustawRole(data.user)) return;

  pokazEkranAplikacji();

  await zapiszLogowanie(data.user);

  uruchomMonitorowanie();

  await pobierzZamowienia();
}

// ==========================================
// WYLOGOWANIE
// ==========================================

async function wyloguj() {
  zatrzymajMonitorowanie();

  ukryjOsobyWniesienia();

  const { error } = await db.auth.signOut();

  if (error) {
    alert(
      "Nie udało się wylogować: " + error.message
    );

    return;
  }

  aktualnyUzytkownik = null;
  czyAdministrator = false;
  czyOdwiedzajacy = false;
  zamowienia = [];

  pokazEkranLogowania();

  $("visitorName").value = "";
  $("password").value = "";

  komunikat("loginMessage", "");
  komunikat("visitorMessage", "");
}

// ==========================================
// POBIERANIE ZAMÓWIEŃ
// ==========================================

async function pobierzZamowienia() {
  if (!aktualnyUzytkownik) return;

  const { data, error } = await db
    .from("zamowienia")
    .select("*")
    .order("created_at", {
      ascending: false
    });

  if (error) {
    alert(
      "Nie udało się pobrać zamówień: " +
      error.message
    );

    console.error(error);

    return;
  }

  zamowienia = data || [];

  odswiezWidoki();
}

// ==========================================
// DODAWANIE I EDYCJA ZAMÓWIEŃ
// ==========================================

async function zapiszZamowienie(event) {
  event.preventDefault();

  if (!czyAdministrator || !aktualnyUzytkownik) {
    alert("Nie masz uprawnień do zmiany zamówień.");
    return;
  }

  const id = $("editId").value;

  const numer = $("numerZamowienia").value.trim();
  const ulica = $("ulica").value.trim();
  const miasto = $("miasto").value.trim();

  const transport = Number($("kwotaTransportu").value);
  const wniesienie = Number($("kwotaWniesienia").value);

  const dataRealizacji = $("dataRealizacji").value;

  const osobyWniesienia = pobierzOsobyZFormularza();

  if (!numer || !ulica || !miasto || !dataRealizacji) {
    komunikat(
      "formMessage",
      "Uzupełnij wszystkie wymagane pola."
    );

    return;
  }

  if (
    transport < 0 ||
    wniesienie < 0 ||
    !Number.isFinite(transport) ||
    !Number.isFinite(wniesienie)
  ) {
    komunikat(
      "formMessage",
      "Kwoty nie mogą być ujemne."
    );

    return;
  }

  const dane = {
    numer_zamowienia: numer,
    ulica,
    miasto,
    adres: `${ulica}, ${miasto}`,
    kwota_transportu: transport,
    kwota_wniesienia: wniesienie,
    data_realizacji: dataRealizacji,
    osoby_wniesienia: osobyWniesienia,
    user_id: ADMIN_UID
  };

  const przycisk = $("submitOrder");

  przycisk.disabled = true;
  przycisk.textContent = "Zapisywanie...";

  let wynik;

  if (id) {
    wynik = await db
      .from("zamowienia")
      .update(dane)
      .eq("id", id);
  } else {
    wynik = await db
      .from("zamowienia")
      .insert([dane]);
  }

  przycisk.disabled = false;

  przycisk.textContent = id
    ? "Zapisz zmiany"
    : "Dodaj zamówienie";

  if (wynik.error) {
    komunikat(
      "formMessage",
      "Błąd zapisu: " + wynik.error.message
    );

    console.error(wynik.error);

    return;
  }

  komunikat(
    "formMessage",
    id
      ? "Zamówienie zostało zaktualizowane."
      : "Zamówienie zostało dodane.",
    true
  );

  wyczyscFormularz();

  await pobierzZamowienia();
}

function wyczyscFormularz() {
  $("orderForm").reset();

  $("editId").value = "";

  $("kwotaTransportu").value = "0";
  $("kwotaWniesienia").value = "0";

  $("dataRealizacji").value = dzisiaj();

  ustawOsobyWFormularzu([]);

  $("formTitle").textContent = "Dodaj nowe zamówienie";
  $("submitOrder").textContent = "Dodaj zamówienie";

  $("cancelEdit").classList.add("hidden");
}

function edytujZamowienie(id) {
  if (!czyAdministrator) return;

  const z = zamowienia.find(
    item => String(item.id) === String(id)
  );

  if (!z) return;

  $("editId").value = z.id;

  $("numerZamowienia").value =
    z.numer_zamowienia || "";

  $("ulica").value = adresUlica(z);
  $("miasto").value = adresMiasto(z);

  $("kwotaTransportu").value =
    Number(z.kwota_transportu || 0);

  $("kwotaWniesienia").value =
    Number(z.kwota_wniesienia || 0);

  $("dataRealizacji").value =
    z.data_realizacji || dzisiaj();

  ustawOsobyWFormularzu(z.osoby_wniesienia);

  $("formTitle").textContent = "Edytuj zamówienie";
  $("submitOrder").textContent = "Zapisz zmiany";

  $("cancelEdit").classList.remove("hidden");

  pokazStrone("dashboard");

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

// ==========================================
// USUWANIE ZAMÓWIEŃ
// ==========================================

async function usunZamowienie(id) {
  if (!czyAdministrator) return;

  const potwierdzenie = confirm(
    "Czy na pewno chcesz usunąć to zamówienie?"
  );

  if (!potwierdzenie) return;

  const { error } = await db
    .from("zamowienia")
    .delete()
    .eq("id", id);

  if (error) {
    alert(
      "Nie udało się usunąć zamówienia: " +
      error.message
    );

    return;
  }

  await pobierzZamowienia();
}

window.edytujZamowienie = edytujZamowienie;
window.usunZamowienie = usunZamowienie;

// ==========================================
// TABELE
// ==========================================

function przyciskiAkcji(z) {
  if (!czyAdministrator) return "";

  return `
    <div class="action-buttons">
      <button
        class="edit-button"
        onclick="edytujZamowienie('${bezpiecznyTekst(z.id)}')"
      >Edytuj</button>

      <button
        class="delete-button"
        onclick="usunZamowienie('${bezpiecznyTekst(z.id)}')"
      >Usuń</button>
    </div>
  `;
}

function komorkaWniesienia(z) {
  return `
    <td>
      <span
        class="carrying-amount"
        data-order-id="${bezpiecznyTekst(z.id)}"
        tabindex="0"
        role="button"
        aria-label="Pokaż osoby wykonujące wniesienie"
      >${kwota(z.kwota_wniesienia)}</span>
    </td>
  `;
}

function wierszZamowienia(
  z,
  pokazDate = false,
  pokazAkcje = false
) {
  const transport = Number(z.kwota_transportu || 0);
  const wniesienie = Number(z.kwota_wniesienia || 0);

  return `
    <tr>
      <td>${bezpiecznyTekst(z.numer_zamowienia)}</td>

      <td>${bezpiecznyTekst(adresUlica(z))}</td>

      <td>${bezpiecznyTekst(adresMiasto(z))}</td>

      <td>${kwota(transport)}</td>

      ${komorkaWniesienia(z)}

      <td><strong>${kwota(transport + wniesienie)}</strong></td>

      ${
        pokazDate
          ? `<td>${bezpiecznyTekst(formatujDate(z.data_realizacji))}</td>`
          : ""
      }

      ${
        pokazAkcje && czyAdministrator
          ? `<td>${przyciskiAkcji(z)}</td>`
          : ""
      }
    </tr>
  `;
}

function wypelnijTabele(
  elementId,
  lista,
  pokazDate = false,
  pokazAkcje = false
) {
  const element = $(elementId);

  if (!element) return;

  if (!lista.length) {
    let kolumny = 6;

    if (pokazDate) {
      kolumny = czyAdministrator && pokazAkcje ? 8 : 7;
    }

    element.innerHTML = `
      <tr>
        <td colspan="${kolumny}">
          Brak zamówień do wyświetlenia.
        </td>
      </tr>
    `;

    return;
  }

  element.innerHTML = lista
    .map(z =>
      wierszZamowienia(z, pokazDate, pokazAkcje)
    )
    .join("");
}

// ==========================================
// STATYSTYKI
// ==========================================

function odswiezStatystyki() {
  const transport = zamowienia.reduce(
    (s, z) => s + Number(z.kwota_transportu || 0),
    0
  );

  const wniesienie = zamowienia.reduce(
    (s, z) => s + Number(z.kwota_wniesienia || 0),
    0
  );

  $("totalOrders").textContent = zamowienia.length;

  $("totalTransport").textContent = kwota(transport);

  $("totalCarrying").textContent = kwota(wniesienie);

  $("totalAmount").textContent =
    kwota(transport + wniesienie);
}

// ==========================================
// PODSUMOWANIA
// ==========================================

function filtrujWidoki() {
  const dzien = $("filterDay").value;
  const miesiac = $("filterMonth").value;
  const rok = $("filterYear").value;

  const listaDnia = dzien
    ? zamowienia.filter(
        z => z.data_realizacji === dzien
      )
    : [];

  const listaMiesiaca = miesiac
    ? zamowienia.filter(
        z => (z.data_realizacji || "").startsWith(miesiac)
      )
    : [];

  const listaRoku = rok
    ? zamowienia.filter(
        z => (z.data_realizacji || "").startsWith(String(rok))
      )
    : [];

  wypelnijTabele("dayOrders", listaDnia);
  wypelnijTabele("monthOrders", listaMiesiaca);
  wypelnijTabele("yearOrders", listaRoku);

  function podsumuj(lista) {
    return {
      transport: lista.reduce(
        (s, z) => s + Number(z.kwota_transportu || 0),
        0
      ),

      wniesienie: lista.reduce(
        (s, z) => s + Number(z.kwota_wniesienia || 0),
        0
      )
    };
  }

  const dzienne = podsumuj(listaDnia);

  $("daySummary").textContent =
    `Zamówienia: ${listaDnia.length} | Łącznie: ${
      kwota(dzienne.transport + dzienne.wniesienie)
    }`;

  const miesieczne = podsumuj(listaMiesiaca);

  $("monthTransport").textContent =
    kwota(miesieczne.transport);

  $("monthCarrying").textContent =
    kwota(miesieczne.wniesienie);

  $("monthTotal").textContent =
    kwota(miesieczne.transport + miesieczne.wniesienie);

  const roczne = podsumuj(listaRoku);

  $("yearTransport").textContent =
    kwota(roczne.transport);

  $("yearCarrying").textContent =
    kwota(roczne.wniesienie);

  $("yearTotal").textContent =
    kwota(roczne.transport + roczne.wniesienie);
}

function odswiezWidoki() {
  odswiezStatystyki();

  wypelnijTabele(
    "recentOrders",
    zamowienia.slice(0, 5),
    true,
    true
  );

  wypelnijTabele(
    "allOrders",
    zamowienia,
    true,
    true
  );

  filtrujWidoki();
}

// ==========================================
// NAWIGACJA
// ==========================================

function pokazStrone(nazwa) {
  if (nazwa === "activity" && !czyAdministrator) {
    return;
  }

  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  document.querySelectorAll(".nav-button").forEach(button => {
    button.classList.remove("active");
  });

  const strona = $("page-" + nazwa);

  if (strona) {
    strona.classList.add("active");
  }

  const przycisk = document.querySelector(
    `.nav-button[data-page="${nazwa}"]`
  );

  if (przycisk) {
    przycisk.classList.add("active");
  }

  const tytuly = {
    dashboard: "Panel główny",
    orders: "Wszystkie zamówienia",
    day: "Podsumowanie dnia",
    month: "Podsumowanie miesiąca",
    year: "Podsumowanie roku",
    activity: "Aktywność użytkowników"
  };

  $("pageTitle").textContent =
    tytuly[nazwa] || "Panel";

  if (nazwa === "activity" && czyAdministrator) {
    odswiezAktywnoscAdministratora();
  }
}

// ==========================================
// WYSZUKIWANIE
// ==========================================

function szukajZamowien() {
  const fraza = $("searchOrders").value
    .trim()
    .toLowerCase();

  const wynik = zamowienia.filter(z => {
    return [
      z.numer_zamowienia,
      adresUlica(z),
      adresMiasto(z),
      z.adres,
      ...(Array.isArray(z.osoby_wniesienia)
        ? z.osoby_wniesienia
        : [])
    ].some(wartosc =>
      String(wartosc || "")
        .toLowerCase()
        .includes(fraza)
    );
  });

  wypelnijTabele(
    "allOrders",
    wynik,
    true,
    true
  );
}

// ==========================================
// OKIENKO OSÓB WYKONUJĄCYCH WNIESIENIE
// ==========================================

const carryingTooltip = $("carryingTooltip");

function pokazOsobyWniesienia(element) {
  const id = element.dataset.orderId;

  const zamowienie = zamowienia.find(
    z => String(z.id) === String(id)
  );

  if (!zamowienie) return;

  const osoby = Array.isArray(zamowienie.osoby_wniesienia)
    ? zamowienie.osoby_wniesienia
    : [];

  carryingTooltip.innerHTML = `
    <strong>Osoby wykonujące wniesienie:</strong>

    ${
      osoby.length
        ? osoby.map(osoba =>
            `<span>${bezpiecznyTekst(osoba)}</span>`
          ).join("")
        : "<span>Nie przypisano osób.</span>"
    }
  `;

  carryingTooltip.classList.add("visible");

  const rect = element.getBoundingClientRect();

  const tooltipRect =
    carryingTooltip.getBoundingClientRect();

  let left = rect.left;
  let top = rect.bottom + 8;

  if (left + tooltipRect.width > window.innerWidth - 10) {
    left = window.innerWidth - tooltipRect.width - 10;
  }

  if (left < 10) {
    left = 10;
  }

  if (top + tooltipRect.height > window.innerHeight - 10) {
    top = rect.top - tooltipRect.height - 8;
  }

  if (top < 10) {
    top = 10;
  }

  carryingTooltip.style.left = left + "px";
  carryingTooltip.style.top = top + "px";
}

function ukryjOsobyWniesienia() {
  carryingTooltip.classList.remove("visible");
}

// MYSZKA

document.addEventListener("mouseover", event => {
  const element = event.target.closest(".carrying-amount");

  if (element) {
    pokazOsobyWniesienia(element);
  }
});

document.addEventListener("mouseout", event => {
  const element = event.target.closest(".carrying-amount");

  if (element) {
    ukryjOsobyWniesienia();
  }
});

// KLAWIATURA

document.addEventListener("focusin", event => {
  const element = event.target.closest(".carrying-amount");

  if (element) {
    pokazOsobyWniesienia(element);
  }
});

document.addEventListener("focusout", event => {
  if (event.target.closest(".carrying-amount")) {
    ukryjOsobyWniesienia();
  }
});

// TELEFON

document.addEventListener("click", event => {
  const element = event.target.closest(".carrying-amount");

  if (element) {
    pokazOsobyWniesienia(element);
  } else {
    ukryjOsobyWniesienia();
  }
});

window.addEventListener(
  "scroll",
  ukryjOsobyWniesienia,
  true
);

// ==========================================
// DATY
// ==========================================

function ustawDaty() {
  const dzis = dzisiaj();

  $("currentDate").textContent =
    new Date().toLocaleDateString("pl-PL", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    });

  $("dataRealizacji").value = dzis;
  $("filterDay").value = dzis;
  $("filterMonth").value = dzis.slice(0, 7);
  $("filterYear").value = dzis.slice(0, 4);
}

// ==========================================
// OBSŁUGA PRZYCISKÓW
// ==========================================

$("visitorForm").addEventListener(
  "submit",
  wejdzJakoOdwiedzajacy
);

$("loginForm").addEventListener(
  "submit",
  zaloguj
);

$("logoutButton").addEventListener(
  "click",
  wyloguj
);

$("orderForm").addEventListener(
  "submit",
  zapiszZamowienie
);

$("cancelEdit").addEventListener("click", () => {
  wyczyscFormularz();
  komunikat("formMessage", "");
});

document.querySelectorAll(".nav-button").forEach(button => {
  button.addEventListener("click", () => {
    pokazStrone(button.dataset.page);
  });
});

$("filterDay").addEventListener(
  "change",
  filtrujWidoki
);

$("filterMonth").addEventListener(
  "change",
  filtrujWidoki
);

$("filterYear").addEventListener(
  "input",
  filtrujWidoki
);

$("searchOrders").addEventListener(
  "input",
  szukajZamowien
);

// ==========================================
// START APLIKACJI
// ==========================================

async function startAplikacji() {
  ustawDaty();

  const { data, error } = await db.auth.getSession();

  if (error) {
    console.error(
      "Błąd sprawdzania sesji:",
      error.message
    );

    pokazEkranLogowania();

    return;
  }

  const sesja = data.session;

  if (sesja) {
    if (!ustawRole(sesja.user)) {
      return;
    }

    pokazEkranAplikacji();

    uruchomMonitorowanie();

    await pobierzZamowienia();
  } else {
    pokazEkranLogowania();
  }
}

startAplikacji();
