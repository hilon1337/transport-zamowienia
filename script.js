
const SUPABASE_URL = "https://vltbyfjeeynpccbnncdv.supabase.co";
const SUPABASE_KEY = "sb_publishable_icMgyMpsqQjSR06PtvMXIA_vtTK6m2p";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let aktualnyUzytkownik = null;
let zamowienia = [];

const $ = (id) => document.getElementById(id);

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
  const lokalnaData = new Date(data.getTime() - data.getTimezoneOffset() * 60000);
  return lokalnaData.toISOString().slice(0, 10);
}

function adresUlica(z) {
  // Dla starych rekordów, które nie mają jeszcze osobnych pól.
  return z.ulica || z.adres || "";
}

function adresMiasto(z) {
  return z.miasto || "";
}

function suma(z) {
  return Number(z.kwota_transportu || 0) +
         Number(z.kwota_wniesienia || 0);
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
  element.textContent = tekst;
  element.style.color = sukces ? "#86efac" : "#fca5a5";
}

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

  aktualnyUzytkownik = data.user;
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
  zamowienia = [];
  pokazEkranLogowania();
}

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

async function zapiszZamowienie(event) {
  event.preventDefault();

  if (!aktualnyUzytkownik) {
    alert("Najpierw zaloguj się do aplikacji.");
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

  if (transport < 0 || wniesienie < 0 ||
      !Number.isFinite(transport) || !Number.isFinite(wniesienie)) {
    komunikat("formMessage", "Kwoty nie mogą być ujemne.");
    return;
  }

  const dane = {
    numer_zamowienia: numer,
    ulica: ulica,
    miasto: miasto,

    // Stara kolumna jest NOT NULL, dlatego nadal ją uzupełniamy.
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
      .eq("user_id", aktualnyUzytkownik.id);
  } else {
    wynik = await db
      .from("zamowienia")
      .insert([dane]);
  }

  przycisk.disabled = false;
  przycisk.textContent = id ? "Zapisz zmiany" : "Dodaj zamówienie";

  if (wynik.error) {
    komunikat("formMessage", "Błąd zapisu: " + wynik.error.message);
    return;
  }

  komunikat(
    "formMessage",
    id ? "Zamówienie zostało zaktualizowane." : "Zamówienie zostało dodane.",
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

async function usunZamowienie(id) {
  const potwierdzenie = confirm("Czy na pewno chcesz usunąć to zamówienie?");
  if (!potwierdzenie) return;

  const { error } = await db
    .from("zamowienia")
    .delete()
    .eq("id", id)
    .eq("user_id", aktualnyUzytkownik.id);

  if (error) {
    alert("Nie udało się usunąć zamówienia: " + error.message);
    return;
  }

  await pobierzZamowienia();
}

function przyciskiAkcji(z) {
  return `
    <div class="action-buttons">
      <button class="edit-button" onclick="edytujZamowienie('${z.id}')">Edytuj</button>
      <button class="delete-button" onclick="usunZamowienie('${z.id}')">Usuń</button>
    </div>
  `;
}

function wierszZamowienia(z, akcje = false) {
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
      ${akcje ? `<td>${bezpiecznyTekst(z.data_realizacji || "")}</td><td>${przyciskiAkcji(z)}</td>` : ""}
    </tr>
  `;
}

function wypelnijTabele(elementId, lista, akcje = false) {
  const element = $(elementId);

  if (!lista.length) {
    element.innerHTML = `<tr><td colspan="${akcje ? 8 : 6}">Brak zamówień do wyświetlenia.</td></tr>`;
    return;
  }

  element.innerHTML = lista
    .map(z => wierszZamowienia(z, akcje))
    .join("");
}

function odswiezStatystyki() {
  const transport = zamowienia.reduce(
    (s, z) => s + Number(z.kwota_transportu || 0), 0
  );

  const wniesienie = zamowienia.reduce(
    (s, z) => s + Number(z.kwota_wniesienia || 0), 0
  );

  $("totalOrders").textContent = zamowienia.length;
  $("totalTransport").textContent = kwota(transport);
  $("totalCarrying").textContent = kwota(wniesienie);
  $("totalAmount").textContent = kwota(transport + wniesienie);
}

function filtrujWidoki() {
  const dzien = $("filterDay").value;
  const miesiac = $("filterMonth").value;
  const rok = $("filterYear").value;

  const listaDnia = dzien
    ? zamowienia.filter(z => z.data_realizacji === dzien)
    : [];

  const listaMiesiaca = miesiac
    ? zamowienia.filter(z => (z.data_realizacji || "").startsWith(miesiac))
    : [];

  const listaRoku = rok
    ? zamowienia.filter(z => (z.data_realizacji || "").startsWith(String(rok)))
    : [];

  wypelnijTabele("dayOrders", listaDnia);
  wypelnijTabele("monthOrders", listaMiesiaca);
  wypelnijTabele("yearOrders", listaRoku);

  const podsumuj = lista => ({
    transport: lista.reduce((s, z) => s + Number(z.kwota_transportu || 0), 0),
    wniesienie: lista.reduce((s, z) => s + Number(z.kwota_wniesienia || 0), 0)
  });

  const dzienne = podsumuj(listaDnia);
  $("daySummary").textContent =
    `Zamówienia: ${listaDnia.length} | Łącznie: ${kwota(dzienne.transport + dzienne.wniesienie)}`;

  const miesieczne = podsumuj(listaMiesiaca);
  $("monthTransport").textContent = kwota(miesieczne.transport);
  $("monthCarrying").textContent = kwota(miesieczne.wniesienie);
  $("monthTotal").textContent = kwota(miesieczne.transport + miesieczne.wniesienie);

  const roczne = podsumuj(listaRoku);
  $("yearTransport").textContent = kwota(roczne.transport);
  $("yearCarrying").textContent = kwota(roczne.wniesienie);
  $("yearTotal").textContent = kwota(roczne.transport + roczne.wniesienie);
}

function odswiezWidoki() {
  odswiezStatystyki();

  wypelnijTabele(
    "recentOrders",
    zamowienia.slice(0, 5),
    true
  );

  wypelnijTabele(
    "allOrders",
    zamowienia,
    true
  );

  filtrujWidoki();
}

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

  wypelnijTabele("allOrders", wynik, true);
}

function ustawDaty() {
  const dzis = dzisiaj();

  $("currentDate").textContent = new Date().toLocaleDateString("pl-PL", {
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
    aktualnyUzytkownik = sesja.user;
    pokazEkranAplikacji();
    await pobierzZamowienia();
  } else {
    pokazEkranLogowania();
  }
}

startAplikacji();
