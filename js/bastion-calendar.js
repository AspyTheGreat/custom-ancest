// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/* =========================================================
   THE BASTION - fantasy calendar applet
   ---------------------------------------------------------
   Year   : 400 days
   Months : 10 months of 40 days each
   Weeks  : 5 weeks of 8 days per month
   Currently at 1st of Teudsin, 3319.
   ========================================================= */

(function () {
  "use strict";

  /* ---------- calendar constants ---------- */

  const MONTHS = [
    "Frestin",
    "Skondin",
    "Thidrin",
    "Teudsin",
    "Wesendin",
    "Thedsin",
    "Feudorin",
    "Surtaedin",
    "Sonnaen",
    "Mendasin",
  ];

  // Names of the weeks, in order, within each month.
  const WEEKS = ["Oder", "Tuiler", "Thaler", "Fesser", "Fowen"];

  // Names of the days, in order, within each week.
  const DAYS = [
    "Jenda",
    "Josta",
    "Horoda",
    "Freida",
    "Thrinda",
    "Veroda",
    "Kneda",
    "Nelidna",
  ];

  const MONTHS_IN_YEAR = 10;
  const DAYS_IN_WEEK = 8;
  const WEEKS_IN_MONTH = 5;
  const DAYS_IN_MONTH = WEEKS_IN_MONTH * DAYS_IN_WEEK; // 40
  const DAYS_IN_YEAR = MONTHS_IN_YEAR * DAYS_IN_MONTH; // 400

  // The calendar currently stands at 1st of Teudsin, 3319.
  const TODAY = {
    year: 3319,
    monthIndex: MONTHS.indexOf("Teudsin"),
    day: 1,
  };

  /* ---------- pure helpers ---------- */

  function ordinal(n) {
    const rem100 = n % 100;
    if (rem100 >= 11 && rem100 <= 13) return n + "th";
    switch (n % 10) {
      case 1: return n + "st";
      case 2: return n + "nd";
      case 3: return n + "rd";
      default: return n + "th";
    }
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // 0-based day index within a month -> named day / named week.
  // Every month contains whole weeks, so each month repeats the same inner
  // week layout. NOTE: which named weekday day 1 falls on isn't specified;
  // rendering assumes day 1 = first named day ("Jenda").
  function weekdayIndexInMonth(dayInMonth) {
    return (dayInMonth - 1) % DAYS_IN_WEEK;
  }

  function weekIndexInMonth(dayInMonth) {
    return Math.floor((dayInMonth - 1) / DAYS_IN_WEEK);
  }

  function dayNameFor(dayInMonth) {
    return DAYS[weekdayIndexInMonth(dayInMonth)];
  }

  function weekNameFor(dayInMonth) {
    return WEEKS[weekIndexInMonth(dayInMonth)];
  }

  function formatLongDate(dateInfo) {
    return ordinal(dateInfo.day) + " of " + MONTHS[dateInfo.monthIndex] + " " + dateInfo.year;
  }

  function shiftMonth(viewed, delta) {
    let monthIndex = viewed.monthIndex + delta;
    let year = viewed.year;
    while (monthIndex < 0) { monthIndex += MONTHS_IN_YEAR; year -= 1; }
    while (monthIndex >= MONTHS_IN_YEAR) { monthIndex -= MONTHS_IN_YEAR; year += 1; }
    return { year: year, monthIndex: monthIndex };
  }

  /* ---------- rendering ---------- */

  // Events are keyed per calendar day. Event titles are plain strings;
  // events are held in memory for this page session only (user accounts
  // and persistence come later); they aren't saved anywhere.
  function dateKey(year, monthIndex, dayInMonth) {
    return year + "-" + monthIndex + "-" + dayInMonth;
  }

  function eventsForDay(eventsByDay, key) {
    if (!eventsByDay) return [];
    const events = eventsByDay[key];
    return Array.isArray(events) ? events : [];
  }

  function renderMonthGrid(viewedYear, viewedMonthIndex, todayInfo, eventsByDay) {
    const monthName = MONTHS[viewedMonthIndex];
    let html = '<table class="calendar-grid">';
    html += "<thead><tr>";
    html += '<th scope="col" class="calendar-corner">Week</th>';
    for (let i = 0; i < DAYS.length; i++) {
      html += '<th scope="col" class="calendar-day-name">' + escapeHtml(DAYS[i]) + "</th>";
    }
    html += "</tr></thead><tbody>";

    for (let week = 0; week < WEEKS_IN_MONTH; week++) {
      html += "<tr>";
      html += '<th scope="row" class="calendar-week-name">' + escapeHtml(WEEKS[week]) + "</th>";
      for (let col = 0; col < DAYS_IN_WEEK; col++) {
        const day = week * DAYS_IN_WEEK + col + 1;
        const isToday =
          !!todayInfo &&
          todayInfo.year === viewedYear &&
          todayInfo.monthIndex === viewedMonthIndex &&
          todayInfo.day === day;
        const dayEvents = eventsForDay(eventsByDay, dateKey(viewedYear, viewedMonthIndex, day));
        const eventCount = dayEvents.length;
        const cls =
          "calendar-day" +
          (isToday ? " calendar-day--today" : "") +
          (eventCount > 0 ? " calendar-day--has-events" : "");
        const ariaCurrent = isToday ? ' aria-current="date"' : "";
        const eventSummary =
          eventCount === 0 ? "no events" : eventCount + (eventCount === 1 ? " event" : " events");
        const ariaLabel =
          escapeHtml(dayNameFor(day)) + ", " + ordinal(day) + " of " + escapeHtml(monthName) +
          "; " + eventSummary + "; view or add events";
        const eventBadge =
          eventCount > 0
            ? '<span class="calendar-event-count" aria-hidden="true">' + eventCount + "</span>"
            : "";
        html +=
          '<td class="' + cls + '">' +
          '<button type="button" class="calendar-day-button" data-cal-day="' + day + '"' +
          ' aria-label="' + ariaLabel + '" title="View or add events"' + ariaCurrent + ">" +
          '<span class="calendar-day-number">' + day + "</span>" +
          eventBadge +
          "</button>" +
          "</td>";
      }
      html += "</tr>";
    }

    html += "</tbody></table>";
    return html;
  }

  /* ---------- DOM wiring ---------- */

  function findPart(root, name) {
    return root.querySelector('[data-cal="' + name + '"]');
  }

  function init() {
    const root = document.getElementById("bastion-calendar");
    if (!root) return;

    let viewed = { year: TODAY.year, monthIndex: TODAY.monthIndex };
    let selectedDate = null;             // day whose event pop-up is open
    const eventsByDay = Object.create(null); // dateKey -> array of event titles

    function render() {
      const monthTitle = findPart(root, "month-title");
      if (monthTitle) monthTitle.textContent = MONTHS[viewed.monthIndex] + " " + viewed.year;

      const todayLong = findPart(root, "today-long");
      if (todayLong) todayLong.textContent = formatLongDate(TODAY);

      const grid = findPart(root, "grid");
      if (grid) grid.innerHTML = renderMonthGrid(viewed.year, viewed.monthIndex, TODAY, eventsByDay);
    }

    function renderEventDialog() {
      if (!selectedDate) return;

      const eventTitle = findPart(root, "event-dialog-title");
      if (eventTitle) eventTitle.textContent = "Events on " + formatLongDate(selectedDate);

      const key = dateKey(selectedDate.year, selectedDate.monthIndex, selectedDate.day);
      const dayEvents = eventsForDay(eventsByDay, key);

      const eventList = findPart(root, "event-list");
      if (eventList) {
        eventList.innerHTML = dayEvents
          .map(function (eventName) {
            return '<li class="calendar-event-item">' + escapeHtml(eventName) + "</li>";
          })
          .join("");
      }

      const eventEmpty = findPart(root, "event-empty");
      if (eventEmpty) eventEmpty.hidden = dayEvents.length > 0;
    }

    function openDayDialog(dayInMonth) {
      selectedDate = { year: viewed.year, monthIndex: viewed.monthIndex, day: dayInMonth };
      renderEventDialog();

      const eventDialog = findPart(root, "event-dialog");
      if (eventDialog && !eventDialog.open) {
        if (typeof eventDialog.showModal === "function") eventDialog.showModal();
        else eventDialog.setAttribute("open", "");
      }

      const input = findPart(root, "event-input");
      if (input) { input.value = ""; input.focus(); }
    }

    function closeEventDialog() {
      const eventDialog = findPart(root, "event-dialog");
      if (eventDialog && eventDialog.open && typeof eventDialog.close === "function") eventDialog.close();
      else if (eventDialog) eventDialog.removeAttribute("open");
      selectedDate = null;
    }

    function addEventToSelectedDay(rawText) {
      const text = String(rawText || "").trim();
      if (!text || !selectedDate) return false;

      const key = dateKey(selectedDate.year, selectedDate.monthIndex, selectedDate.day);
      if (!eventsByDay[key]) eventsByDay[key] = [];
      eventsByDay[key].push(text);

      render();
      renderEventDialog();
      return true;
    }

    // Event pop-up form
    const eventForm = findPart(root, "event-form");
    if (eventForm) {
      const eventInput = findPart(root, "event-input");
      if (eventInput && typeof eventInput.setCustomValidity === "function") {
        eventInput.addEventListener("input", function () { eventInput.setCustomValidity(""); });
      }

      eventForm.addEventListener("submit", function (event) {
        event.preventDefault();
        const input = findPart(root, "event-input");
        const value = input ? input.value : "";

        if (input && typeof input.setCustomValidity === "function") {
          if (value.trim() === "") {
            input.setCustomValidity("Enter an event name.");
            if (typeof input.reportValidity === "function") input.reportValidity();
          } else {
            input.setCustomValidity("");
          }
        }

        if (addEventToSelectedDay(value)) {
          if (input) {
            input.value = "";
            if (typeof input.setCustomValidity === "function") input.setCustomValidity("");
          }
        }
      });
    }

    const eventDialog = findPart(root, "event-dialog");
    if (eventDialog) eventDialog.addEventListener("close", function () { selectedDate = null; });

    root.addEventListener("click", function (event) {
      const target = event.target;
      if (!target || typeof target.closest !== "function") return;

      // Clicking any day opens that day's event pop-up.
      const dayBtn = target.closest("button[data-cal-day]");
      if (dayBtn && root.contains(dayBtn)) {
        openDayDialog(Number(dayBtn.getAttribute("data-cal-day")));
        return;
      }

      const btn = target.closest("button[data-cal]");
      if (!btn || !root.contains(btn)) return;

      const action = btn.getAttribute("data-cal");
      if (action === "event-close") {
        closeEventDialog();
      } else if (action === "prev-month") {
        viewed = shiftMonth(viewed, -1);
        render();
      } else if (action === "next-month") {
        viewed = shiftMonth(viewed, 1);
        render();
      } else if (action === "today") {
        viewed = { year: TODAY.year, monthIndex: TODAY.monthIndex };
        render();
      }
    });

    render();
  }

  /* ---------- exports (testing) + boot ---------- */

  const api = {
    MONTHS: MONTHS,
    WEEKS: WEEKS,
    DAYS: DAYS,
    MONTHS_IN_YEAR: MONTHS_IN_YEAR,
    DAYS_IN_WEEK: DAYS_IN_WEEK,
    WEEKS_IN_MONTH: WEEKS_IN_MONTH,
    DAYS_IN_MONTH: DAYS_IN_MONTH,
    DAYS_IN_YEAR: DAYS_IN_YEAR,
    TODAY: TODAY,
    ordinal: ordinal,
    escapeHtml: escapeHtml,
    weekdayIndexInMonth: weekdayIndexInMonth,
    weekIndexInMonth: weekIndexInMonth,
    dayNameFor: dayNameFor,
    weekNameFor: weekNameFor,
    formatLongDate: formatLongDate,
    shiftMonth: shiftMonth,
    renderMonthGrid: renderMonthGrid,
    dateKey: dateKey,
    eventsForDay: eventsForDay,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }
})();
