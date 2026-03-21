import EInvoiceClient from "./eInvoiceClient";
import LoginEndpoint from "./endpoints/platform/loginEndpoint";
import DocumentTypeEndpoint from "./endpoints/platform/documentTypeEndpoint";
import NotificationEndpoint from "./endpoints/platform/notificationEndpoint";
import DocumentEndpoint from "./endpoints/eInvoice/documentEndpoint";
import DocumentSubmissionEndpoint from "./endpoints/eInvoice/documentSubmissionEndpoint";
import IEInvoiceClient from "./IEInvoiceClient";
import AxiosHttpClient from "./axiosHttpClient";
import TaxPayerQRCodeInfoEndpoint from "./endpoints/eInvoice/taxPayerQRCodeInfoEndpoint";
import TaxPayerTinEndpoint from "./endpoints/eInvoice/taxPayerTinEndpoint";

class EInvoiceClientFactory {
    static createClient(baseURL: URL): IEInvoiceClient {
        const httpClient = new AxiosHttpClient();
        return new EInvoiceClient(
            new LoginEndpoint(baseURL, httpClient),
            new DocumentTypeEndpoint(baseURL, httpClient),
            new NotificationEndpoint(baseURL, httpClient),
            new DocumentEndpoint(baseURL, httpClient),
            new DocumentSubmissionEndpoint(baseURL, httpClient),
            new TaxPayerTinEndpoint(baseURL, httpClient),
            new TaxPayerQRCodeInfoEndpoint(baseURL, httpClient)
        );
    }
}

export default EInvoiceClientFactory;