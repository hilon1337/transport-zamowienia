
// ==========================================
// KONFIGURACJA SUPABASE
// ==========================================

const SUPABASE_URL = "https://vltbyfjeeynpccbnncdv.supabase.co";
const SUPABASE_KEY = "sb_publishable_icMgyMpsqQjSR06PtvMXIA_vtTK6m2p";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ==========================================
// UPRAWNIENIA UŻYTKOWNIKÓW
// ==========================================

const ADMIN_UID = "0eb59e5b-8cc1-4721-b9a1-d41c21b029ff";
const VIEWER_UID = "2ed71cd4-fee9-43fe-a29b-1b3480c10cf5";

let aktualnyUzytkownik = null;
let czyAdministrator = false;
let zamowienia = [];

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

// ==========================================
// ROZPOZNAWANIE ROLI
// ==========================================

function ustawRole(user) {
  aktualnyUzytkownik = user;
  czyAdministrator = user.id === ADMIN_UID;

  if (user.id !== ADMIN_UID && user.id !== VIEWER_UID) {
    alert("To konto nie ma przydzielonego dostępu do aplikacji.");
    wyloguj();
    return false;
  }

  // Informacja o zalogowanej osobie
  const email = user.email || "Użytkownik";
  $("loggedUser").textContent = email;
  $("userInitial").textContent = email.charAt(0).toUpperCase();

  $("userRole").textContent = czyAdministrator
    ? "Administrator"
    : "Tryb podglądu";

  // Ukrywanie formularza i przycisków administratora
  document.querySelectorAll(".admin-only").forEach(element => {
    element.classList.toggle("hidden", !czyAdministrator);
  });

  // W trybie podglądu nie ma możliwości edycji formularza
  if (!czyAdministrator) {
    $("adminFormPanel").classList.add("hidden");
  }

  return true;
}

// ==========================================
// EKRANY
// ==========================================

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
// LOGOWANIE
// ==========================================

async function zaloguj(event) {
  event.preventDefault();

  komunikat("loginMessage", "Logowanie...");

  const email = $("email").value.trim();
  const password = $("password").value;

  const { data, error } = await db.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    komunikat("loginMessage", "Błąd logowania: " + error.message);
    return;
  }

  if (!ustawRole(data.user)) return;

  pokazEkranAplikacji();
  await pobierzZamowienia();
}

async function wyloguj() {
  const { error } = await db.auth.signOut();

  if (error) {
    alert("Nie udało się wylogować: " + error.message);
    return;
  }

  aktualnyUzytkownik = null;
  czyAdministrator = false;
  zamowienia = [];

  pokazEkranLogowania();
}

// ==========================================
// POBIERANIE ZAMÓWIEŃ
// ==========================================

async function pobierzZamowienia() {
  if (!aktualnyUzytkownik) return;

  const { data, error } = await db
    .from("zamowienia")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    alert("Nie udało się pobrać zamówień: " + error.message);
    return;
  }

  zamowienia = data || [];
  odswiezWidoki();
}

// ==========================================
// DODAWANIE I EDYCJA
// ==========================================

async function zapiszZamowienie(event) {
  event.preventDefault();

  // Dodatkowe zabezpieczenie po stronie aplikacji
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

  if (!numer || !ulica || !miasto || !dataRealizacji) {
    komunikat("formMessage", "Uzupełnij wszystkie wymagane pola.");
    return;
  }

  if (
    transport < 0 ||
    wniesienie < 0 ||
    !Number.isFinite(transport) ||
    !Number.isFinite(wniesienie)
  ) {
    komunikat("formMessage", "Kwoty nie mogą być ujemne.");
    return;
  }

  const dane = {
    numer_zamowienia: numer,
    ulica: ulica,
    miasto: miasto,
    adres: `${ulica}, ${miasto}`,
    kwota_transportu: transport,
    kwota_wniesienia: wniesienie,
    data_realizacji: dataRealizacji,
    user_id: aktualnyUzytkownik.id
  };

  const przycisk = $("submitOrder");
  przycisk.disabled = true;
  przycisk.textContent = "Zapisywanie...";

  let wynik;

  if (id) {
    wynik = await db
      .from("zamowienia")
      .update(dane)
      .eq("id", id)
      .eq("user_id", ADMIN_UID);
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
    komunikat("formMessage", "Błąd zapisu: " + wynik.error.message);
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

  $("formTitle").textContent = "Dodaj nowe zamówienie";
  $("submitOrder").textContent = "Dodaj zamówienie";
  $("cancelEdit").classList.add("hidden");
}

function edytujZamowienie(id) {
  if (!czyAdministrator) {
    alert("Nie masz uprawnień do edycji.");
    return;
  }

  const z = zamowienia.find(item => String(item.id) === String(id));
  if (!z) return;

  $("editId").value = z.id;
  $("numerZamowienia").value = z.numer_zamowienia || "";
  $("ulica").value = adresUlica(z);
  $("miasto").value = adresMiasto(z);
  $("kwotaTransportu").value = Number(z.kwota_transportu || 0);
  $("kwotaWniesienia").value = Number(z.kwota_wniesienia || 0);
  $("dataRealizacji").value = z.data_realizacji || dzisiaj();

  $("formTitle").textContent = "Edytuj zamówienie";
  $("submitOrder").textContent = "Zapisz zmiany";
  $("cancelEdit").classList.remove("hidden");

  pokazStrone("dashboard");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ==========================================
// USUWANIE
// ==========================================

async function usunZamowienie(id) {
  if (!czyAdministrator) {
    alert("Nie masz uprawnień do usuwania.");
    return;
  }

  const potwierdzenie = confirm(
    "Czy na pewno chcesz usunąć to zamówienie?"
  );

  if (!potwierdzenie) return;

  const { error } = await db
    .from("zamowienia")
    .delete()
    .eq("id", id);

  if (error) {
    alert("Nie udało się usunąć zamówienia: " + error.message);
    return;
  }

  await pobierzZamowienia();
}

// Udostępnienie funkcji przyciskom w tabelach
window.edytujZamowienie = edytujZamowienie;
window.usunZamowienie = usunZamowienie;

// ==========================================
// WYŚWIETLANIE TABEL
// ==========================================

function przyciskiAkcji(z) {
  if (!czyAdministrator) return "";

  return `
    <div class="action-buttons">
      <button class="edit-button"
        onclick="edytujZamowienie('${z.id}')">Edytuj</button>
      <button class="delete-button"
        onclick="usunZamowienie('${z.id}')">Usuń</button>
    </div>
  `;
}

function wierszZamowienia(z, pokazDate = true, pokazAkcje = false) {
  const transport = Number(z.kwota_transportu || 0);
  const wniesienie = Number(z.kwota_wniesienia || 0);

  return `
    <tr>
      <td>${bezpiecznyTekst(z.numer_zamowienia)}</td>
      <td>${bezpiecznyTekst(adresUlica(z))}</td>
      <td>${bezpiecznyTekst(adresMiasto(z))}</td>
      <td>${kwota(transport)}</td>
      <td>${kwota(wniesienie)}</td>
      <td><strong>${kwota(transport + wniesienie)}</strong></td>
      ${pokazDate
        ? `<td>${bezpiecznyTekst(z.data_realizacji || "")}</td>`
        : ""}
      ${pokazAkcje && czyAdministrator
        ? `<td>${przyciskiAkcji(z)}</td>`
        : ""}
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
    const kolumny = pokazDate
      ? (czyAdministrator && pokazAkcje ? 8 : 7)
      : 6;

    element.innerHTML = `
      <tr>
        <td colspan="${kolumny}">Brak zamówień do wyświetlenia.</td>
      </tr>
    `;
    return;
  }

  element.innerHTML = lista
    .map(z => wierszZamowienia(z, pokazDate, pokazAkcje))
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
  $("totalAmount").textContent = kwota(transport + wniesienie);
}

// ==========================================
// PODSUMOWANIA DNIA, MIESIĄCA I ROKU
// ==========================================

function filtrujWidoki() {
  const dzien = $("filterDay").value;
  const miesiac = $("filterMonth").value;
  const rok = $("filterYear").value;

  const listaDnia = dzien
    ? zamowienia.filter(z => z.data_realizacji === dzien)
    : [];

  const listaMiesiaca = miesiac
    ? zamowienia.filter(z =>
        (z.data_realizacji || "").startsWith(miesiac)
      )
    : [];

  const listaRoku = rok
    ? zamowienia.filter(z =>
        (z.data_realizacji || "").startsWith(String(rok))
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

  $("monthTransport").textContent = kwota(miesieczne.transport);
  $("monthCarrying").textContent = kwota(miesieczne.wniesienie);
  $("monthTotal").textContent = kwota(
    miesieczne.transport + miesieczne.wniesienie
  );

  const roczne = podsumuj(listaRoku);

  $("yearTransport").textContent = kwota(roczne.transport);
  $("yearCarrying").textContent = kwota(roczne.wniesienie);
  $("yearTotal").textContent = kwota(
    roczne.transport + roczne.wniesienie
  );
}

// ==========================================
// ODŚWIEŻANIE WIDOKÓW
// ==========================================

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
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  document.querySelectorAll(".nav-button").forEach(button => {
    button.classList.remove("active");
  });

  const strona = $("page-" + nazwa);
  if (strona) strona.classList.add("active");

  const przycisk = document.querySelector(
    `.nav-button[data-page="${nazwa}"]`
  );

  if (przycisk) przycisk.classList.add("active");

  const tytuly = {
    dashboard: "Panel główny",
    orders: "Wszystkie zamówienia",
    day: "Podsumowanie dnia",
    month: "Podsumowanie miesiąca",
    year: "Podsumowanie roku"
  };

  $("pageTitle").textContent = tytuly[nazwa] || "Panel";
}

// ==========================================
// WYSZUKIWANIE
// ==========================================

function szukajZamowien() {
  const fraza = $("searchOrders").value.trim().toLowerCase();

  const wynik = zamowienia.filter(z => {
    return [
      z.numer_zamowienia,
      adresUlica(z),
      adresMiasto(z),
      z.adres
    ].some(wartosc =>
      String(wartosc || "").toLowerCase().includes(fraza)
    );
  });

  wypelnijTabele("allOrders", wynik, true, true);
}

// ==========================================
// DATY I START
// ==========================================

function ustawDaty() {
  const dzis = dzisiaj();

  $("currentDate").textContent = new Date().toLocaleDateString(
    "pl-PL",
    {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    }
  );

  $("dataRealizacji").value = dzis;
  $("filterDay").value = dzis;
  $("filterMonth").value = dzis.slice(0, 7);
  $("filterYear").value = dzis.slice(0, 4);
}

// ==========================================
// OBSŁUGA PRZYCISKÓW
// ==========================================

$("loginForm").addEventListener("submit", zaloguj);
$("logoutButton").addEventListener("click", wyloguj);
$("orderForm").addEventListener("submit", zapiszZamowienie);

$("cancelEdit").addEventListener("click", () => {
  wyczyscFormularz();
  komunikat("formMessage", "");
});

document.querySelectorAll(".nav-button").forEach(button => {
  button.addEventListener("click", () => {
    pokazStrone(button.dataset.page);
  });
});

$("filterDay").addEventListener("change", filtrujWidoki);
$("filterMonth").addEventListener("change", filtrujWidoki);
$("filterYear").addEventListener("input", filtrujWidoki);
$("searchOrders").addEventListener("input", szukajZamowien);

// ==========================================
// SPRAWDZENIE SESJI PRZY URUCHOMIENIU
// ==========================================

async function startAplikacji() {
  ustawDaty();

  const { data, error } = await db.auth.getSession();

  if (error) {
    console.error("Błąd sprawdzania sesji:", error.message);
    pokazEkranLogowania();
    return;
  }

  const sesja = data.session;

  if (sesja) {
    if (!ustawRole(sesja.user)) return;

    pokazEkranAplikacji();
    await pobierzZamowienia();
  } else {
    pokazEkranLogowania();
  }
}

startAplikacji();
