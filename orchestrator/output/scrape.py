from bs4 import BeautifulSoup
import requests
def scrape_website(url):
    response = requests.get(url)
    soup = BeautifulSoup(response.text, 'html.parser')
    return soup
if __name__ == '__main__':
    url = 'https://example.com'
    soup = scrape_website(url)
    print(soup.prettify())