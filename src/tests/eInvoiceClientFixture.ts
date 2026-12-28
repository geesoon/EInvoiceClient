import EInvoiceClient from "../core/eInvoiceClient";
import ITokenStore from "../core/ITokenStore";
import DocumentEndpoint from "../core/endpoints/eInvoice/documentEndpoint";
import DocumentSubmissionEndpoint from "../core/endpoints/eInvoice/documentSubmissionEndpoint";
import TaxPayerQRCodeInfoEndpoint from "../core/endpoints/eInvoice/taxPayerQRCodeInfoEndpoint";
import TaxPayerTinEndpoint from "../core/endpoints/eInvoice/taxPayerTinEndpoint";
import DocumentTypeEndpoint from "../core/endpoints/platform/documentTypeEndpoint";
import LoginEndpoint from "../core/endpoints/platform/loginEndpoint";
import NotificationEndpoint from "../core/endpoints/platform/notificationEndpoint";

export function createTokenStoreMock(accessToken = "access-token"): jest.Mocked<ITokenStore> {
  return {
    getAccessToken: jest.fn().mockReturnValue(accessToken),
  } as unknown as jest.Mocked<ITokenStore>;
}

export function createEInvoiceClientFixture(tokenStore: ITokenStore | null = createTokenStoreMock()) {
  const endpoints = {
    login: { loginAsync: jest.fn() },
    documentType: {
      getAsync: jest.fn(),
      getByIdAsync: jest.fn(),
      getByVersionAsync: jest.fn(),
    },
    notification: { getAsync: jest.fn() },
    document: {
      cancelDocumentAsync: jest.fn(),
      rejectDocumentAsync: jest.fn(),
      getRecentDocumentAsync: jest.fn(),
      searchDocumentAsync: jest.fn(),
      getDocumentAsync: jest.fn(),
      getDocumentDetailAsync: jest.fn(),
    },
    documentSubmission: {
      submitDocumentsAsync: jest.fn(),
      getSubmissionAsync: jest.fn(),
    },
    taxPayerTin: {
      validateTinAsync: jest.fn(),
      searchTinAsync: jest.fn(),
    },
    taxPayerQRCodeInfo: { searchQRCodeInfo: jest.fn() },
  };

  const client = new EInvoiceClient(
    endpoints.login as unknown as LoginEndpoint,
    endpoints.documentType as unknown as DocumentTypeEndpoint,
    endpoints.notification as unknown as NotificationEndpoint,
    endpoints.document as unknown as DocumentEndpoint,
    endpoints.documentSubmission as unknown as DocumentSubmissionEndpoint,
    endpoints.taxPayerTin as unknown as TaxPayerTinEndpoint,
    endpoints.taxPayerQRCodeInfo as unknown as TaxPayerQRCodeInfoEndpoint,
    tokenStore,
  );

  return { client, endpoints, tokenStore };
}
