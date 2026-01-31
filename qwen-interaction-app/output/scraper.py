import requests
from bs4 import BeautifulSoup

def fetch_search_results(url):
    response = requests.get(url)
    if response.status_code == 200:
        return response.text
    else:
        raise Exception('Failed to fetch the page')
