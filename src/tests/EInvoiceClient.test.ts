import { faker } from "./testFaker";
import { createEInvoiceClientFixture, createTokenStoreMock } from "./eInvoiceClientFixture";
import {
  cancelDocumentRequestBuilder,
  cancelDocumentResponseBuilder,
  documentDetailsBuilder,
  documentExtendedBuilder,
  documentTypeBuilder,
  documentTypeResponseBuilder,
  getDocumentDetailRequestBuilder,
  getDocumentRequestBuilder,
  getNotificationRequestBuilder,
  getNotificationResponseBuilder,
  getRecentDocumentRequestBuilder,
  getRecentDocumentResponse,
  getSubmissionRequestBuilder,
  getSubmissionResponseBuilder,
  loginRequestBuilder,
  loginResponseBuilder,
  searchDocumentRequestBuilder,
  searchDocumentResponseBuilder,
  searchTaxPayerQRCodeInfoRequestBuilder,
  searchTaxPayerQRCodeInfoResponseBuilder,
  searchTaxPayerTinRequestBuilder,
  searchTaxPayerTinResponseBuilder,
  submissionResponseBuilder,
  submitDocumentRequestBuilder,
  validateTaxPayerTinRequestBuilder,
} from "./builders/testDataBuilder";

describe("EInvoiceClient", () => {
  describe("loginAsync", () => {
    it("returns the login response and creates a token store for a taxpayer", async () => {
      const { client, endpoints } = createEInvoiceClientFixture(null);
      const request = loginRequestBuilder().one();
      const response = loginResponseBuilder.one();
      endpoints.login.loginAsync.mockResolvedValue(response);

      const actual = await client.loginAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.login.loginAsync).toHaveBeenCalledWith(request);
      expect(client["tokenStore"]).not.toBeNull();
    });

    it("creates a token store for an intermediary login", async () => {
      const { client, endpoints } = createEInvoiceClientFixture(null);
      const request = loginRequestBuilder().withOnBehalfOf();
      const response = loginResponseBuilder.one();
      endpoints.login.loginAsync.mockResolvedValue(response);

      const actual = await client.loginAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.login.loginAsync).toHaveBeenCalledWith(request);
      expect(client["tokenStore"]).not.toBeNull();
    });

    it("preserves an existing token store", async () => {
      const tokenStore = createTokenStoreMock();
      const { client, endpoints } = createEInvoiceClientFixture(tokenStore);
      const request = loginRequestBuilder().one();
      endpoints.login.loginAsync.mockResolvedValue(loginResponseBuilder.one());

      await client.loginAsync(request);

      expect(endpoints.login.loginAsync).toHaveBeenCalledWith(request);
      expect(client["tokenStore"]).toBe(tokenStore);
    });
  });

  describe("document types", () => {
    it("gets document types", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const response = documentTypeResponseBuilder.one();
      endpoints.documentType.getAsync.mockResolvedValue(response);

      const actual = await client.getDocumentTypeAsync();

      expect(actual).toBe(response);
      expect(endpoints.documentType.getAsync).toHaveBeenCalledWith("access-token");
    });

    it("gets a document type by id", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const id = faker.number.int();
      const response = documentTypeBuilder.one();
      endpoints.documentType.getByIdAsync.mockResolvedValue(response);

      const actual = await client.getDocumentTypeByIdAsync(id);

      expect(actual).toBe(response);
      expect(endpoints.documentType.getByIdAsync).toHaveBeenCalledWith(id, "access-token");
    });

    it("gets a document type version by ids", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const id = faker.number.int();
      const versionId = faker.number.int();
      const response = documentTypeBuilder.one();
      endpoints.documentType.getByVersionAsync.mockResolvedValue(response);

      const actual = await client.getDocumentTypeByVersionAsync(id, versionId);

      expect(actual).toBe(response);
      expect(endpoints.documentType.getByVersionAsync).toHaveBeenCalledWith(id, versionId, "access-token");
    });
  });

  it("gets notifications", async () => {
    const { client, endpoints } = createEInvoiceClientFixture();
    const request = getNotificationRequestBuilder.one();
    const response = getNotificationResponseBuilder.one();
    endpoints.notification.getAsync.mockResolvedValue(response);

    const actual = await client.getNotificationAsync(request);

    expect(actual).toBe(response);
    expect(endpoints.notification.getAsync).toHaveBeenCalledWith(request, "access-token");
  });

  describe("taxpayer lookups", () => {
    it("validates a taxpayer TIN", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const request = validateTaxPayerTinRequestBuilder.one();
      endpoints.taxPayerTin.validateTinAsync.mockResolvedValue(false);

      const actual = await client.validateTaxPayerTinAsync(request);

      expect(actual).toBe(false);
      expect(endpoints.taxPayerTin.validateTinAsync).toHaveBeenCalledWith(request, "access-token");
    });

    it("searches by taxpayer TIN", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const request = searchTaxPayerTinRequestBuilder.one();
      const response = searchTaxPayerTinResponseBuilder.one();
      endpoints.taxPayerTin.searchTinAsync.mockResolvedValue(response);

      const actual = await client.searchTaxPayerTinAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.taxPayerTin.searchTinAsync).toHaveBeenCalledWith(request, "access-token");
    });

    it("searches taxpayer QR code information", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const request = searchTaxPayerQRCodeInfoRequestBuilder.one();
      const response = searchTaxPayerQRCodeInfoResponseBuilder.one();
      endpoints.taxPayerQRCodeInfo.searchQRCodeInfo.mockResolvedValue(response);

      const actual = await client.searchTaxPayerQRCodeInfoAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.taxPayerQRCodeInfo.searchQRCodeInfo).toHaveBeenCalledWith(request, "access-token");
    });
  });

  describe("document submissions", () => {
    it("submits documents", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const request = submitDocumentRequestBuilder.one();
      const response = submissionResponseBuilder.one();
      endpoints.documentSubmission.submitDocumentsAsync.mockResolvedValue(response);

      const actual = await client.submitDocumentsAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.documentSubmission.submitDocumentsAsync).toHaveBeenCalledWith(request, "access-token");
    });

    it("gets a submission", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const request = getSubmissionRequestBuilder.one();
      const response = getSubmissionResponseBuilder.one();
      endpoints.documentSubmission.getSubmissionAsync.mockResolvedValue(response);

      const actual = await client.getSubmissionAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.documentSubmission.getSubmissionAsync).toHaveBeenCalledWith(request, "access-token");
    });
  });

  describe("documents", () => {
    it("cancels a document", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const request = cancelDocumentRequestBuilder.one();
      const response = cancelDocumentResponseBuilder.one();
      endpoints.document.cancelDocumentAsync.mockResolvedValue(response);

      const actual = await client.cancelDocumentAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.document.cancelDocumentAsync).toHaveBeenCalledWith(request, "access-token");
    });

    it("rejects a document", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const request = cancelDocumentRequestBuilder.one();
      const response = cancelDocumentResponseBuilder.one();
      endpoints.document.rejectDocumentAsync.mockResolvedValue(response);

      const actual = await client.rejectDocumentAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.document.rejectDocumentAsync).toHaveBeenCalledWith(request, "access-token");
    });

    it("gets recent documents", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const response = getRecentDocumentResponse.one();
      endpoints.document.getRecentDocumentAsync.mockResolvedValue(response);

      const request = getRecentDocumentRequestBuilder.one();
      const actual = await client.getRecentDocumentAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.document.getRecentDocumentAsync).toHaveBeenCalledWith(request, "access-token");
    });

    it("searches documents", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const request = searchDocumentRequestBuilder.one();
      const response = searchDocumentResponseBuilder.one();
      endpoints.document.searchDocumentAsync.mockResolvedValue(response);

      const actual = await client.searchDocumentAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.document.searchDocumentAsync).toHaveBeenCalledWith(request, "access-token");
    });

    it("gets a document", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const request = getDocumentRequestBuilder.one();
      const response = documentExtendedBuilder.one();
      endpoints.document.getDocumentAsync.mockResolvedValue(response);

      const actual = await client.getDocumentAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.document.getDocumentAsync).toHaveBeenCalledWith(request, "access-token");
    });

    it("gets document details", async () => {
      const { client, endpoints } = createEInvoiceClientFixture();
      const request = getDocumentDetailRequestBuilder.one();
      const response = documentDetailsBuilder.one();
      endpoints.document.getDocumentDetailAsync.mockResolvedValue(response);

      const actual = await client.getDocumentDetailAsync(request);

      expect(actual).toBe(response);
      expect(endpoints.document.getDocumentDetailAsync).toHaveBeenCalledWith(request, "access-token");
    });
  });
});
