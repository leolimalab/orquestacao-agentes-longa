from bs4 import BeautifulSoup
def parse_imoveis(html):
    soup = BeautifulSoup(html, 'html.parser')
    # Using generic CSS selectors to find the cards
    imovel_cards = soup.select('.imovel-card')
    return []