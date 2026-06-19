from setuptools import setup, find_packages

with open("requirements.txt") as f:
    install_requires = f.read().strip().split("\n")

setup(
    name="smart_pos",
    version="0.1.0",
    description="AI-powered Frappe POS app for retail businesses",
    author="Habib",
    author_email="rocketscientistxx@gmail.com",
    packages=find_packages(),
    zip_safe=False,
    include_package_data=True,
    install_requires=install_requires,
)
