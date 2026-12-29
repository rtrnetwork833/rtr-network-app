import { OFFICIAL_DOCUMENTS, type OfficialDocumentKey } from "@/lib/official-documents";

export default function OfficialDocumentContent({ documentKey }: { documentKey: OfficialDocumentKey }) {
  const document = OFFICIAL_DOCUMENTS[documentKey];

  return (
    <article className="official-document-reader">
      <h1>{document.title}</h1>
      {document.subtitle && <p className="official-document-subtitle">{document.subtitle}</p>}
      {document.effectiveDate && <p className="official-document-date">{document.effectiveDate}</p>}
      {document.sections.map((section) => (
        <section className="official-document-section" key={section.heading}>
          <h2>{section.heading}</h2>
          {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          {section.items && (
            <ul>
              {section.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          )}
          {section.trailingParagraphs?.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </section>
      ))}
    </article>
  );
}
