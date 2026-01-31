from bs4 import BeautifulSoup
import requests

def scrape_website(url):
    response = requests.get(url)
    soup = BeautifulSoup(response.text, 'html.parser')
    return soup

# Example usage
def main():
    url = 'https://example.com'
    soup = scrape_website(url)
    print(soup.title.string)

if __name__ == '__main__':
    main()