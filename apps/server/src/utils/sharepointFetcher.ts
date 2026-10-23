import axios from 'axios';
import { readFileSync } from 'fs';
import { config } from '../config';
import { parseExcelBuffer } from './excelParser';

/**
 * Fetch Excel file from SharePoint
 * Uses MS Graph API for authentication
 */
export class SharePointFetcher {
  private tenantId: string;
  private clientId: string;
  private clientSecret: string;

  constructor() {
    this.tenantId = process.env.SHAREPOINT_TENANT_ID || '';
    this.clientId = process.env.SHAREPOINT_CLIENT_ID || '';
    this.clientSecret = process.env.SHAREPOINT_CLIENT_SECRET || '';
  }

  /**
   * Get access token from SharePoint
   */
  private async getAccessToken(): Promise<string> {
    if (!this.tenantId || !this.clientId || !this.clientSecret) {
      throw new Error('SharePoint authentication not configured. Please set SHAREPOINT_TENANT_ID, SHAREPOINT_CLIENT_ID, SHAREPOINT_CLIENT_SECRET in .env');
    }

    const tokenUrl = `https://login.microsoftonline.com/${this.tenantId}/oauth2/v2.0/token`;
    
    const formData = new URLSearchParams();
    formData.append('grant_type', 'client_credentials');
    formData.append('client_id', this.clientId);
    formData.append('client_secret', this.clientSecret);
    formData.append('scope', 'https://graph.microsoft.com/.default');

    const response = await axios.post(tokenUrl, formData, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });

    return response.data.access_token;
  }

  private validateSharepointUrl(rawUrl: string): string {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new Error('URL SharePoint không hợp lệ');
    }

    if (url.protocol !== 'https:') {
      throw new Error('Chỉ hỗ trợ URL https:// cho SharePoint');
    }
    if (url.username || url.password) {
      throw new Error('URL không được chứa thông tin đăng nhập');
    }

    const hostname = url.hostname.toLowerCase();
    if (!hostname.endsWith('.sharepoint.com')) {
      throw new Error('Chỉ hỗ trợ link SharePoint (*.sharepoint.com)');
    }

    const allowedHosts = (process.env.SHAREPOINT_ALLOWED_HOSTS || '')
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean);
    if (allowedHosts.length > 0 && !allowedHosts.includes(hostname)) {
      throw new Error('Tên miền SharePoint không nằm trong danh sách cho phép');
    }

    return url.toString();
  }

  /**
   * Fetch Excel file from SharePoint URL
   * 
   * @param excelUrl SharePoint URL to the Excel file
   * @returns Excel file buffer
   */
  public async fetchExcelFromSharepoint(excelUrl: string): Promise<Buffer> {
    // Extract drive id and item path from URL
    // Format: https://domain.sharepoint.com/:x:/r/sites/sitename/Shared%20Documents/filename.xlsx
    const match = excelUrl.match(/\/:x:\/r\/(.*)$/);
    if (!match) {
      throw new Error('Invalid SharePoint URL format');
    }

    const safeUrl = this.validateSharepointUrl(excelUrl);
    const accessToken = await this.getAccessToken();

    const requestOptions = {
      responseType: 'arraybuffer' as const,
      timeout: 15000,
      maxContentLength: 20 * 1024 * 1024,
      maxRedirects: 3,
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/octet-stream',
      },
      // Không cho redirect sang host khác để tránh lộ token
      beforeRedirect: (options: any) => {
        const redirectHost = String(options.hostname || '').toLowerCase();
        if (!redirectHost.endsWith('.sharepoint.com')) {
          throw new Error('SharePoint redirect đến tên miền không hợp lệ');
        }
      },
    };

    try {
      const response = await axios.get(safeUrl, requestOptions);
      return Buffer.from(response.data);
    } catch (error: any) {
      console.error('Failed to fetch Excel from SharePoint:', error.message);

      const downloadUrl = this.validateSharepointUrl(this.convertSharepointUrlToDownload(safeUrl));
      const response = await axios.get(downloadUrl, requestOptions);
      return Buffer.from(response.data);
    }
  }

  /**
   * Convert SharePoint URL to download URL
   * 
   * @param sharepointUrl SharePoint URL
   * @returns Download URL
   */
  private convertSharepointUrlToDownload(sharepointUrl: string): string {
    // SharePoint URLs like:
    // https://domain.sharepoint.com/:x:/r/sites/sitename/Shared%20Documents/filename.xlsx
    // Can be converted to:
    // https://domain.sharepoint.com/:x:/s/sites/sitename/Shared%20Documents/filename.xlsx?d=wxxxxx
    // This requires additional API call to get download URL
    
    // For simplicity, return the original URL
    // The actual conversion requires Microsoft Graph API
    return sharepointUrl;
  }

  /**
   * Fetch Excel from local file system (for development/testing)
   * 
   * @param filePath Path to local Excel file
   * @returns Array of { name, score } objects
   */
  public async fetchExcelFromFileSystem(filePath: string): Promise<Array<{ name: string; score?: number }>> {
    const buffer = readFileSync(filePath);
    return parseExcelBuffer(buffer);
  }

  /**
   * Fetch and parse Excel from URL
   * 
   * @param excelUrl SharePoint URL or local file path
   * @returns Array of { name, score } objects
   */
  public async fetchAndParseExcel(excelUrl: string): Promise<Array<{ name: string; score?: number }>> {
    // Check if it's a local file path
    if (excelUrl.startsWith('file://') || excelUrl.startsWith('/') || excelUrl.match(/^[a-zA-Z]:\\/)) {
      if (!config.allowLocalExcelSync) {
        throw new Error('Đọc file Excel từ đường dẫn local đã bị tắt. Chỉ hỗ trợ link SharePoint.');
      }
      return this.fetchExcelFromFileSystem(excelUrl.replace('file://', ''));
    }
    
    // Fetch from SharePoint
    const buffer = await this.fetchExcelFromSharepoint(excelUrl);
    return parseExcelBuffer(buffer);
  }
}