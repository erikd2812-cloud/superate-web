"use client";

import { useMemo, useState, useTransition } from "react";
import { submitMultipleSpecialtyRequests } from "@/app/actions/specialty-requests";

type SpecialtyOption = {
  id: number;
  name: string;
  categoryName: string;
  prerequisiteNames: string[];
  prerequisiteIds: number[];
  status: "pending" | "approved" | null;
};

type ResultItem = {
  specialtyId: number;
  status: "sent" | "already_exists" | "prerequisite_missing" | "failed";
  message: string;
};

export function BulkSpecialtyRequests({
  specialties,
  accreditedIds,
}: {
  specialties: SpecialtyOption[];
  accreditedIds: number[];
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [generalError, setGeneralError] = useState("");
  const [isPending, startTransition] = useTransition();

  const accredited = useMemo(() => new Set(accreditedIds), [accreditedIds]);
  const specialtyMap = useMemo(
    () => new Map(specialties.map((item) => [item.id, item])),
    [specialties],
  );
  const filteredSpecialties = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("es");
    if (!normalized) return specialties;
    return specialties.filter((item) =>
      `${item.name} ${item.categoryName} ${item.prerequisiteNames.join(" ")}`
        .toLocaleLowerCase("es")
        .includes(normalized),
    );
  }, [query, specialties]);

  function toggleSpecialty(id: number, checked: boolean) {
    setResults([]);
    setGeneralError("");
    setSelectedIds((current) => {
      if (checked) {
        if (current.includes(id) || current.length >= 20) return current;
        return [...current, id];
      }
      return current.filter((item) => item !== id);
    });
  }

  function submitSelection() {
    if (selectedIds.length === 0 || selectedIds.length > 20 || isPending) return;
    setGeneralError("");
    startTransition(async () => {
      try {
        const response = await submitMultipleSpecialtyRequests(selectedIds);
        setResults(response.results);
        setSelectedIds(
          response.results
            .filter((item) => item.status === "failed" || item.status === "prerequisite_missing")
            .map((item) => item.specialtyId),
        );
      } catch {
        setGeneralError("No se pudo confirmar el resultado. Puedes reintentar: el sistema comprobará primero cuáles ya fueron registradas para evitar duplicados.");
      }
    });
  }

  return (
    <section className="bulk-requests">
      <div className="bulk-requests-heading">
        <div>
          <p className="eyebrow">SOLICITUD MÚLTIPLE</p>
          <h2>Enviar varias solicitudes</h2>
          <p className="bulk-requests-intro">
            Selecciona hasta 20 especialidades. Cada una se registrará como una solicitud independiente.
          </p>
        </div>
        <button
          className="specialty-request-button bulk-toggle"
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((value) => !value)}
        >
          {isOpen ? "Cerrar selección" : "Enviar varias"}
        </button>
      </div>

      {isOpen ? (
        <div className="bulk-requests-panel">
          <label className="bulk-search">
            <span>Buscar especialidad</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Escribe el nombre o la categoría..."
            />
          </label>

          <div className="bulk-selection-summary" aria-live="polite">
            <strong>{selectedIds.length} de 20 seleccionadas</strong>
            <span>El requisito previo debe estar acreditado antes de enviar.</span>
          </div>

          <div className="bulk-specialty-list">
            {filteredSpecialties.map((specialty) => {
              const hasMissingPrerequisite =
                specialty.prerequisiteNames.length > 0 &&
                (specialty.prerequisiteIds.length === 0 ||
                  specialty.prerequisiteIds.some((id) => !accredited.has(id)));
              const unavailable = Boolean(specialty.status) || hasMissingPrerequisite;
              const checked = selectedIds.includes(specialty.id);
              const atLimit = selectedIds.length >= 20 && !checked;

              return (
                <label
                  className={`bulk-specialty-row${unavailable ? " is-unavailable" : ""}`}
                  key={specialty.id}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={unavailable || atLimit || isPending}
                    onChange={(event) => toggleSpecialty(specialty.id, event.target.checked)}
                  />
                  <span className="bulk-specialty-copy">
                    <strong>{specialty.name}</strong>
                    <span>{specialty.categoryName}</span>
                    {specialty.prerequisiteNames.length > 0 ? (
                      <small>
                        Requisito previo: {specialty.prerequisiteNames.join(", ")}
                        {hasMissingPrerequisite ? " · Debes acreditarlo primero" : ""}
                      </small>
                    ) : null}
                    {specialty.status === "pending" ? <small>Ya tienes una solicitud pendiente</small> : null}
                    {specialty.status === "approved" ? <small>Esta especialidad ya está acreditada</small> : null}
                  </span>
                </label>
              );
            })}
            {filteredSpecialties.length === 0 ? (
              <p className="bulk-empty">No se encontraron especialidades con esa búsqueda.</p>
            ) : null}
          </div>

          {generalError ? <p className="request-feedback request-error" role="alert">{generalError}</p> : null}

          {results.length > 0 ? (
            <div className="bulk-results" role="status">
              <strong>Resultado del envío</strong>
              {results.map((item) => (
                <p key={item.specialtyId} className={item.status === "sent" || item.status === "already_exists" ? "bulk-result-ok" : "bulk-result-error"}>
                  <span>{specialtyMap.get(item.specialtyId)?.name ?? `Especialidad #${item.specialtyId}`}</span>
                  <span>{item.message}</span>
                </p>
              ))}
              {selectedIds.length > 0 ? (
                <small>Las especialidades que no se pudieron enviar permanecen seleccionadas para que puedas corregirlas o reintentarlas.</small>
              ) : null}
            </div>
          ) : null}

          <div className="bulk-submit-row">
            <button
              className="specialty-request-button"
              type="button"
              disabled={selectedIds.length === 0 || isPending}
              onClick={submitSelection}
            >
              {isPending ? "Enviando..." : `Enviar selección (${selectedIds.length})`}
            </button>
            <button
              className="bulk-clear"
              type="button"
              disabled={selectedIds.length === 0 || isPending}
              onClick={() => {
                setSelectedIds([]);
                setResults([]);
                setGeneralError("");
              }}
            >
              Limpiar selección
            </button>
          </div>
          {selectedIds.length >= 20 ? <p className="bulk-limit-note">Has alcanzado el máximo de 20 especialidades por envío.</p> : null}
        </div>
      ) : null}
    </section>
  );
}
