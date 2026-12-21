import type { ScreenAnswer } from "@sharadox/interface-web-library/screen-action/type";
import type { FileUploadOptions, UploadActions } from "@sharadox/file-web-library/file-upload/type";
import type { InvoiceRecording } from "@sharadox/invoice-web-library/invoice-record/type";
import type { InvoiceLocale } from "@sharadox/invoice-web-library/invoice-words/type";

export interface InvoiceRecordFormProperties extends UploadActions {
  locale: InvoiceLocale;
  /** The client whose document it is (the form lives on the client's page). */
  customerPartyId: string;
  /** The company's currency (`EUR`). */
  currency: string;
  /** Records it (a server action around `recordInvoice`): null once recorded, or why not. */
  onRecord: (recording: InvoiceRecording) => Promise<ScreenAnswer>;
  /** Today in the company's time zone (the date's default and latest day). */
  today: string;
  /** How the PDF's bytes go to storage (file-web-library's default when left out). */
  send?: FileUploadOptions["send"];
  /** The card's title; the words' Record Invoice by default. */
  title?: string;
}
