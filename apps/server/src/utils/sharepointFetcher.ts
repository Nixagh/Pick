import axios from 'axios';
import { readFileSync } from 'fs';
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

    // For now, try direct download approach
    // This requires the URL to be accessible with proper auth
    const accessToken = await this.getAccessToken();

    // SharePoint URLs often need conversion to API format
    // For now, attempt direct fetch with auth
    try {
      const response = await axios.get(excelUrl, {
        responseType: 'arraybuffer',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Accept': 'application/octet-stream',
        },
      });

      return Buffer.from(response.data);
    } catch (error: any) {
      console.error('Failed to fetch Excel from SharePoint:', error.message);
      
      // If direct fetch fails, try alternative approach
      // SharePoint URLs can be converted to download URLs
      const downloadUrl = this.convertSharepointUrlToDownload(excelUrl);
      
      const response = await axios.get(downloadUrl, {
        responseType: 'arraybuffer',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Accept': 'application/octet-stream',
        },
      });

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
      return this.fetchExcelFromFileSystem(excelUrl.replace('file://', ''));
    }
    
    // Fetch from SharePoint
    const buffer = await this.fetchExcelFromSharepoint(excelUrl);
    return parseExcelBuffer(buffer);
  }
}