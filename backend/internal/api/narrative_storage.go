package api

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

const emptySHA256Hex = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

var minioHTTPClient = &http.Client{
	Timeout: 30 * time.Second,
}

type minioConfig struct {
	Endpoint  string
	AccessKey string
	SecretKey string
	Bucket    string
	PublicURL string
	Region    string
}

// loadMinIOConfig reads MinIO/S3 object storage configuration from environment variables.
// Returns (cfg, true) when MINIO_ENDPOINT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY, and MINIO_BUCKET are all set.
// When unconfigured, narrative asset uploads automatically fall back to local disk (./assets/narrative/).
func loadMinIOConfig() (minioConfig, bool) {
	endpoint := strings.TrimRight(strings.TrimSpace(os.Getenv("MINIO_ENDPOINT")), "/")
	accessKey := strings.TrimSpace(os.Getenv("MINIO_ACCESS_KEY"))
	secretKey := strings.TrimSpace(os.Getenv("MINIO_SECRET_KEY"))
	bucket := strings.Trim(strings.TrimSpace(os.Getenv("MINIO_BUCKET")), "/")

	if endpoint == "" || accessKey == "" || secretKey == "" || bucket == "" {
		return minioConfig{}, false
	}
	if !strings.HasPrefix(endpoint, "http://") && !strings.HasPrefix(endpoint, "https://") {
		endpoint = "http://" + endpoint
	}

	publicURL := strings.TrimRight(strings.TrimSpace(os.Getenv("MINIO_PUBLIC_URL")), "/")
	if publicURL == "" {
		publicURL = endpoint + "/" + bucket
	}
	region := strings.TrimSpace(os.Getenv("MINIO_REGION"))
	if region == "" {
		region = "us-east-1"
	}

	return minioConfig{
		Endpoint:  endpoint,
		AccessKey: accessKey,
		SecretKey: secretKey,
		Bucket:    bucket,
		PublicURL: publicURL,
		Region:    region,
	}, true
}

func awsURIEncodePath(p string) string {
	parts := strings.Split(p, "/")
	for i, seg := range parts {
		parts[i] = awsURIEncodeSegment(seg)
	}
	return strings.Join(parts, "/")
}

func awsURIEncodeSegment(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') ||
			c == '-' || c == '_' || c == '.' || c == '~' {
			b.WriteByte(c)
		} else {
			fmt.Fprintf(&b, "%%%02X", c)
		}
	}
	return b.String()
}

func hmacSHA256(key []byte, data string) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(data))
	return mac.Sum(nil)
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func (c minioConfig) objectURL(objectKey string) (string, string, error) {
	cleanKey := strings.TrimLeft(strings.TrimSpace(objectKey), "/")
	if cleanKey == "" || strings.Contains(cleanKey, "..") {
		return "", "", errors.New("invalid object key")
	}
	canonicalURI := "/" + awsURIEncodeSegment(c.Bucket) + "/" + awsURIEncodePath(cleanKey)
	return c.Endpoint + canonicalURI, canonicalURI, nil
}

func (c minioConfig) signRequest(req *http.Request, canonicalURI, payloadHash string, now time.Time) {
	amzDate := now.UTC().Format("20060102T150405Z")
	dateStamp := now.UTC().Format("20060102")

	host := req.Host
	if host == "" && req.URL != nil {
		host = req.URL.Host
	}

	req.Header.Set("X-Amz-Date", amzDate)
	req.Header.Set("X-Amz-Content-Sha256", payloadHash)

	canonicalHeaders := fmt.Sprintf("host:%s\nx-amz-content-sha256:%s\nx-amz-date:%s\n", host, payloadHash, amzDate)
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"

	canonicalRequest := strings.Join([]string{
		req.Method,
		canonicalURI,
		"",
		canonicalHeaders,
		signedHeaders,
		payloadHash,
	}, "\n")

	credentialScope := fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, c.Region)
	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		credentialScope,
		sha256Hex([]byte(canonicalRequest)),
	}, "\n")

	kDate := hmacSHA256([]byte("AWS4"+c.SecretKey), dateStamp)
	kRegion := hmacSHA256(kDate, c.Region)
	kService := hmacSHA256(kRegion, "s3")
	kSigning := hmacSHA256(kService, "aws4_request")
	signature := hex.EncodeToString(hmacSHA256(kSigning, stringToSign))

	authHeader := fmt.Sprintf(
		"AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s",
		c.AccessKey, credentialScope, signedHeaders, signature,
	)
	req.Header.Set("Authorization", authHeader)
}

func (c minioConfig) putObject(ctx context.Context, objectKey, contentType string, data []byte) (string, error) {
	targetURL, canonicalURI, err := c.objectURL(objectKey)
	if err != nil {
		return "", err
	}
	parsed, err := url.Parse(targetURL)
	if err != nil {
		return "", fmt.Errorf("invalid MINIO_ENDPOINT: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPut, parsed.String(), bytes.NewReader(data))
	if err != nil {
		return "", err
	}
	req.Host = parsed.Host
	req.ContentLength = int64(len(data))
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	req.Header.Set("Cache-Control", "public, max-age=31536000, immutable")

	c.signRequest(req, canonicalURI, sha256Hex(data), time.Now())

	resp, err := minioHTTPClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("minio PUT failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return "", fmt.Errorf("minio PUT returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	cleanKey := strings.TrimLeft(objectKey, "/")
	return c.PublicURL + "/" + cleanKey, nil
}

func (c minioConfig) deleteObject(ctx context.Context, objectKey string) error {
	targetURL, canonicalURI, err := c.objectURL(objectKey)
	if err != nil {
		return err
	}
	parsed, err := url.Parse(targetURL)
	if err != nil {
		return fmt.Errorf("invalid MINIO_ENDPOINT: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, parsed.String(), nil)
	if err != nil {
		return err
	}
	req.Host = parsed.Host

	c.signRequest(req, canonicalURI, emptySHA256Hex, time.Now())

	resp, err := minioHTTPClient.Do(req)
	if err != nil {
		return fmt.Errorf("minio DELETE failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound || (resp.StatusCode >= 200 && resp.StatusCode < 300) {
		return nil
	}
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
	return fmt.Errorf("minio DELETE returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
}

// extractObjectKey maps a stored public MinIO URL back to its bucket object key.
func (c minioConfig) extractObjectKey(filePath string) (string, bool) {
	prefix := c.PublicURL + "/"
	if !strings.HasPrefix(filePath, prefix) {
		return "", false
	}
	key := strings.TrimLeft(strings.TrimPrefix(filePath, prefix), "/")
	if key == "" || strings.Contains(key, "..") {
		return "", false
	}
	return key, true
}
