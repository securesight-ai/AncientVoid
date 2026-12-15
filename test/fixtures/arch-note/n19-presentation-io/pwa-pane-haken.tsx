// Beispiel N19 (T112.118): sauber — die Komponente ruft nur einen Haken der application.
interface Props {
  letzte: string[];
  onSuche: (begriff: string) => void;
}

export function SucheKnopf({ letzte, onSuche }: Props) {
  return (
    <button type="button" onClick={() => onSuche(letzte[0] ?? "")}>
      {letzte.length}
    </button>
  );
}
